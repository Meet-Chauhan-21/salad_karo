const mongoose = require("mongoose");
const OrderModel = require("../models/order.model");
const UserModel = require("../models/user.model");
const KitchenModel = require("../models/kitchen.model");
const SettingsModel = require("../models/settings.model");
const PayoutModel = require("../models/payout.model");
const { haversineKm, hasCoords } = require("../utils/geo.utils");
const { actorLabel } = require("../utils/actor.utils");
const { revokeAllSessions } = require("../utils/token.utils");
const { str, toNumberOrNull, isObjectId } = require("../utils/validate.utils");
const {
    POOL_STATUSES, RIDER_ACTIVE_STATUSES, MAX_ACTIVE_PER_RIDER,
    riderEarningFor, assignRider, releaseRider
} = require("../services/delivery.service");

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round((n || 0) * 100) / 100;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const startOfTodayIST = () => {
    const n = new Date(Date.now() + IST_OFFSET_MS);
    return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) - IST_OFFSET_MS);
};
/** A rider whose last GPS update is older than this is shown as "location stale". */
const LOCATION_FRESH_MS = 3 * 60 * 1000;

/* ------------------------------------------------------------------ */
/*  Views                                                              */
/* ------------------------------------------------------------------ */

/** What a rider sees about an order: pickup, drop, cash to collect. Never the door code. */
const riderOrderView = (o, kitchen, me) => {
    const drop = o.deliveryLocation || {};
    const pickupKm = me && hasCoords(me.lat, me.lng) && kitchen && hasCoords(kitchen.lat, kitchen.lng)
        ? round1(haversineKm(me.lat, me.lng, kitchen.lat, kitchen.lng)) : null;
    return {
        _id: o._id,
        status: o.status,
        orderDate: o.orderDate,
        items: (o.items || []).filter((i) => i.itemType !== 'membership').map((i) => ({ name: i.name, quantity: i.quantity })),
        itemCount: (o.items || []).reduce((s, i) => s + (i.itemType === 'membership' ? 0 : i.quantity), 0),
        total: o.total,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        cashToCollect: o.paymentMethod === 'COD' && o.paymentStatus !== 'Paid' ? o.total : 0,
        kitchen: kitchen ? {
            _id: kitchen._id, name: kitchen.name, phone: kitchen.phone || '', address: [kitchen.address, kitchen.area, kitchen.city].filter(Boolean).join(', '),
            lat: kitchen.lat ?? null, lng: kitchen.lng ?? null
        } : { name: o.kitchenName || '' },
        customer: {
            name: o.userName || 'Customer',
            phone: o.userPhone || '',
            address: o.userAddress || '',
            landmark: drop.landmark || '',
            lat: drop.lat ?? null,
            lng: drop.lng ?? null,
            instructions: o.deliveryInstructions || ''
        },
        tripKm: Number.isFinite(o.riderDistanceKm) ? o.riderDistanceKm : (Number.isFinite(o.kitchenDistanceKm) ? o.kitchenDistanceKm : null),
        pickupKm,
        riderAssignedAt: o.riderAssignedAt || null,
        pickedUpAt: o.pickedUpAt || null,
        deliveredAt: o.status === 'Delivered' ? o.deliveryDate : null,
        riderEarning: o.riderEarning || 0
    };
};

const riderEarningsStats = async (riderId) => {
    const id = new mongoose.Types.ObjectId(String(riderId));
    const today = startOfTodayIST();
    const [row] = await OrderModel.aggregate([
        { $match: { rider: id, status: 'Delivered' } },
        {
            $group: {
                _id: null,
                totalDeliveries: { $sum: 1 },
                totalEarnings: { $sum: '$riderEarning' },
                todayDeliveries: { $sum: { $cond: [{ $gte: ['$deliveryDate', today] }, 1, 0] } },
                todayEarnings: { $sum: { $cond: [{ $gte: ['$deliveryDate', today] }, '$riderEarning', 0] } },
                cashCollected: { $sum: { $cond: [{ $eq: ['$paymentMethod', 'COD'] }, '$total', 0] } }
            }
        }
    ]);
    const [paid] = await PayoutModel.aggregate([
        { $match: { rider: id } },
        { $group: { _id: null, paidOut: { $sum: '$amount' }, lastPayoutAt: { $max: '$paidAt' } } }
    ]);
    const totalEarnings = round2(row?.totalEarnings);
    const paidOut = round2(paid?.paidOut);
    return {
        totalDeliveries: row?.totalDeliveries || 0,
        totalEarnings,
        todayDeliveries: row?.todayDeliveries || 0,
        todayEarnings: round2(row?.todayEarnings),
        paidOut,
        balanceDue: round2(totalEarnings - paidOut),
        lastPayoutAt: paid?.lastPayoutAt || null
    };
};

const kitchensById = async (ids) => {
    const uniq = [...new Set(ids.filter(Boolean).map(String))];
    if (!uniq.length) return new Map();
    const list = await KitchenModel.find({ _id: { $in: uniq } }).select('name phone address area city lat lng').lean();
    return new Map(list.map((k) => [String(k._id), k]));
};

/** Orders waiting for a rider, near this rider (or all, when locations are unknown). */
const availableOrdersFor = async (me, settings) => {
    const orders = await OrderModel.find({
        rider: null,
        kitchen: { $ne: null },
        status: { $in: POOL_STATUSES },
        'items.itemType': 'salad'
    }).sort({ orderDate: 1 }).limit(50).lean();
    const kitchens = await kitchensById(orders.map((o) => o.kitchen));
    const radius = Number(settings.riderRadiusKm) || 0;
    return orders
        .map((o) => riderOrderView(o, kitchens.get(String(o.kitchen)), me))
        .filter((v) => !radius || v.pickupKm === null || v.pickupKm <= radius)
        .sort((a, b) => (a.pickupKm ?? 999) - (b.pickupKm ?? 999));
};

/* ------------------------------------------------------------------ */
/*  Rider app                                                          */
/* ------------------------------------------------------------------ */

/** Everything the rider screen needs in one poll. */
const getRiderBoard = async (req, res) => {
    try {
        const me = req.dbUser;
        const settings = await SettingsModel.getSettings();
        const [activeRaw, recentRaw, stats] = await Promise.all([
            OrderModel.find({ rider: me._id, status: { $in: RIDER_ACTIVE_STATUSES } }).sort({ riderAssignedAt: 1 }).lean(),
            OrderModel.find({ rider: me._id, status: 'Delivered', deliveryDate: { $gte: startOfTodayIST() } }).sort({ deliveryDate: -1 }).limit(30).lean(),
            riderEarningsStats(me._id)
        ]);
        const kitchens = await kitchensById([...activeRaw, ...recentRaw].map((o) => o.kitchen));
        const pos = me.rider || {};
        const available = pos.isOnline ? await availableOrdersFor(pos, settings) : [];
        res.status(200).json({
            success: true,
            rider: {
                _id: me._id,
                name: me.name,
                phone: me.phone || '',
                vehicleType: pos.vehicleType || 'bike',
                vehicleNumber: pos.vehicleNumber || '',
                isOnline: Boolean(pos.isOnline),
                onlineSince: pos.onlineSince || null,
                locationAt: pos.locationAt || null
            },
            settings: {
                deliveryOtpEnabled: settings.deliveryOtpEnabled !== false,
                riderBasePay: settings.riderBasePay,
                riderPerKmPay: settings.riderPerKmPay,
                maxActive: MAX_ACTIVE_PER_RIDER
            },
            stats,
            active: activeRaw.map((o) => riderOrderView(o, kitchens.get(String(o.kitchen)), pos)),
            available,
            recent: recentRaw.map((o) => riderOrderView(o, kitchens.get(String(o.kitchen)), pos))
        });
    } catch (err) {
        console.error("Rider board error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Go online / offline, update vehicle details. */
const updateRiderStatus = async (req, res) => {
    try {
        const me = req.dbUser;
        const b = req.body || {};
        const rider = me.rider ? (me.rider.toObject?.() || { ...me.rider }) : { vehicleType: 'bike' };
        let message = "Saved";
        if (b.isOnline !== undefined) {
            const online = Boolean(b.isOnline);
            if (!online) {
                const carrying = await OrderModel.countDocuments({ rider: me._id, status: 'Out for Delivery' });
                if (carrying) return res.status(400).json({ success: false, message: "Deliver the order you are carrying before going offline" });
            }
            rider.isOnline = online;
            rider.onlineSince = online ? new Date() : undefined;
            message = online ? "You are online — new delivery requests will appear here" : "You are offline";
        }
        if (b.vehicleType !== undefined && ['bike', 'scooter', 'cycle', 'ev', 'other'].includes(b.vehicleType)) rider.vehicleType = b.vehicleType;
        if (b.vehicleNumber !== undefined) rider.vehicleNumber = str(b.vehicleNumber, 20).toUpperCase();
        me.rider = rider;
        await me.save();
        res.status(200).json({ success: true, message, rider: { isOnline: Boolean(rider.isOnline), vehicleType: rider.vehicleType, vehicleNumber: rider.vehicleNumber || '' } });
    } catch (err) {
        console.error("Rider status error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Live location from the rider's phone (every ~15 s while online). */
const updateRiderLocation = async (req, res) => {
    try {
        const lat = toNumberOrNull(req.body?.lat);
        const lng = toNumberOrNull(req.body?.lng);
        if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            return res.status(400).json({ success: false, message: "Invalid location" });
        }
        const at = new Date();
        await UserModel.updateOne({ _id: req.dbUser._id }, { $set: { 'rider.lat': lat, 'rider.lng': lng, 'rider.locationAt': at } });
        // Customers tracking these orders see the rider move
        await OrderModel.updateMany(
            { rider: req.dbUser._id, status: { $in: RIDER_ACTIVE_STATUSES } },
            { $set: { riderLocation: { lat, lng, at } } }
        );
        res.status(200).json({ success: true });
    } catch (err) {
        console.error("Rider location error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const loadMyOrder = async (req, res) => {
    const { orderId } = req.params;
    if (!isObjectId(orderId)) {
        res.status(400).json({ success: false, message: "Invalid order id" });
        return null;
    }
    const order = await OrderModel.findOne({ _id: orderId, rider: req.dbUser._id }).select('+deliveryOtp');
    if (!order) {
        res.status(404).json({ success: false, message: "This order is not assigned to you" });
        return null;
    }
    return order;
};

/** First come, first served: the atomic update makes sure only one rider gets the order. */
const acceptOrder = async (req, res) => {
    try {
        const { orderId } = req.params;
        if (!isObjectId(orderId)) return res.status(400).json({ success: false, message: "Invalid order id" });
        const me = req.dbUser;
        if (!me.rider?.isOnline) return res.status(400).json({ success: false, message: "Go online to accept deliveries" });
        const active = await OrderModel.countDocuments({ rider: me._id, status: { $in: RIDER_ACTIVE_STATUSES } });
        if (active >= MAX_ACTIVE_PER_RIDER) return res.status(400).json({ success: false, message: `You can carry up to ${MAX_ACTIVE_PER_RIDER} orders at a time` });

        const claimed = await OrderModel.findOneAndUpdate(
            { _id: orderId, rider: null, kitchen: { $ne: null }, status: { $in: POOL_STATUSES } },
            { $set: { rider: me._id, riderName: me.name, riderPhone: me.phone || '', riderAssignedAt: new Date() } },
            { new: true }
        );
        if (!claimed) return res.status(409).json({ success: false, message: "Another delivery partner already took this order" });

        const kitchen = await KitchenModel.findById(claimed.kitchen).lean();
        claimed.rider = null; // let assignRider write the log + distance consistently
        assignRider(claimed, me, { by: actorLabel(me), action: 'accepted', kitchen });
        if (hasCoords(me.rider?.lat, me.rider?.lng)) claimed.riderLocation = { lat: me.rider.lat, lng: me.rider.lng, at: me.rider.locationAt || new Date() };
        await claimed.save();
        res.status(200).json({ success: true, message: `Order accepted — head to ${kitchen?.name || 'the kitchen'}` });
    } catch (err) {
        console.error("Accept order error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Rider collected the food from the kitchen. */
const pickupOrder = async (req, res) => {
    try {
        const order = await loadMyOrder(req, res);
        if (!order) return;
        if (order.status === 'Out for Delivery') return res.status(200).json({ success: true, message: "Already picked up" });
        if (!POOL_STATUSES.includes(order.status)) return res.status(400).json({ success: false, message: `This order is ${order.status.toLowerCase()}` });
        order.status = 'Out for Delivery';
        order.pickedUpAt = new Date();
        order.statusHistory.push({ status: 'Out for Delivery', by: `${order.riderName} (rider)` });
        order.riderLog.push({ rider: order.rider, riderName: order.riderName, action: 'picked_up', by: actorLabel(req.dbUser) });
        await order.save();
        res.status(200).json({ success: true, message: "Picked up — drive safe!" });
    } catch (err) {
        console.error("Pickup order error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Delivered at the door: the customer's 4-digit code proves it. */
const deliverOrder = async (req, res) => {
    try {
        const order = await loadMyOrder(req, res);
        if (!order) return;
        if (order.status === 'Delivered') return res.status(200).json({ success: true, message: "Already delivered" });
        if (order.status !== 'Out for Delivery') return res.status(400).json({ success: false, message: "Mark the order picked up first" });

        const settings = await SettingsModel.getSettings();
        if (settings.deliveryOtpEnabled !== false && order.deliveryOtp) {
            const otp = str(String(req.body?.otp ?? ''), 6).replace(/[^0-9]/g, '');
            if (!otp) return res.status(400).json({ success: false, message: "Ask the customer for their 4-digit delivery code", code: "OTP_REQUIRED" });
            if (otp !== order.deliveryOtp) return res.status(400).json({ success: false, message: "Wrong delivery code. Ask the customer to check the order page.", code: "OTP_WRONG" });
        }

        order.status = 'Delivered';
        order.deliveryDate = new Date();
        if (order.paymentMethod === 'COD') order.paymentStatus = 'Paid';
        order.riderEarning = riderEarningFor(order, settings);
        order.statusHistory.push({ status: 'Delivered', by: `${order.riderName} (rider)` });
        order.riderLog.push({ rider: order.rider, riderName: order.riderName, action: 'delivered', by: actorLabel(req.dbUser) });
        await order.save();
        res.status(200).json({ success: true, message: `Delivered! You earned ₹${order.riderEarning}`, earning: order.riderEarning });
    } catch (err) {
        console.error("Deliver order error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Rider can't do this delivery (before pickup): it goes back to the pool. */
const releaseOrder = async (req, res) => {
    try {
        const order = await loadMyOrder(req, res);
        if (!order) return;
        if (order.status === 'Out for Delivery' || order.pickedUpAt) {
            return res.status(400).json({ success: false, message: "You already picked this order up — call the store team" });
        }
        const reason = str(req.body?.reason, 120);
        releaseRider(order, { by: `${actorLabel(req.dbUser)}${reason ? ` — ${reason}` : ''}`, action: 'released' });
        await order.save();
        res.status(200).json({ success: true, message: "Order released to other delivery partners" });
    } catch (err) {
        console.error("Release order error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Payouts                                                            */
/* ------------------------------------------------------------------ */

const PAYOUT_METHODS = ['UPI', 'Bank transfer', 'Cash', 'Other'];
const payoutView = (p) => ({ _id: p._id, amount: p.amount, method: p.method, reference: p.reference || '', note: p.note || '', paidAt: p.paidAt, by: p.by || '' });

const riderPayoutSummary = async (riderId) => {
    const rider = await UserModel.findOne({ _id: riderId, role: 'delivery' }).select('name phone').lean();
    if (!rider) return null;
    const [stats, payouts] = await Promise.all([
        riderEarningsStats(rider._id),
        PayoutModel.find({ rider: rider._id }).sort({ paidAt: -1 }).limit(200).lean()
    ]);
    return {
        rider: { _id: rider._id, name: rider.name, phone: rider.phone || '' },
        summary: { earnings: stats.totalEarnings, paidOut: stats.paidOut, balanceDue: stats.balanceDue, deliveredOrders: stats.totalDeliveries, lastPayoutAt: stats.lastPayoutAt },
        payouts: payouts.map(payoutView)
    };
};

const getMyRiderPayouts = async (req, res) => {
    try {
        const data = await riderPayoutSummary(req.dbUser._id);
        if (!data) return res.status(404).json({ success: false, message: "Not found" });
        res.status(200).json({ success: true, ...data });
    } catch (err) {
        console.error("My rider payouts error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const listRiderPayouts = async (req, res) => {
    try {
        if (!isObjectId(req.params.riderId)) return res.status(400).json({ success: false, message: "Invalid rider" });
        const data = await riderPayoutSummary(req.params.riderId);
        if (!data) return res.status(404).json({ success: false, message: "Delivery partner not found" });
        res.status(200).json({ success: true, ...data });
    } catch (err) {
        console.error("Rider payouts error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const createRiderPayout = async (req, res) => {
    try {
        const { riderId } = req.params;
        if (!isObjectId(riderId)) return res.status(400).json({ success: false, message: "Invalid rider" });
        if (!(await UserModel.exists({ _id: riderId, role: 'delivery' }))) return res.status(404).json({ success: false, message: "Delivery partner not found" });
        const b = req.body || {};
        const amount = round2(toNumberOrNull(b.amount));
        if (!amount || amount < 1 || amount > 10000000) return res.status(400).json({ success: false, message: "Enter the amount paid" });
        let paidAt = new Date();
        if (b.paidAt) {
            const d = new Date(b.paidAt);
            if (Number.isNaN(d.getTime()) || d > new Date(Date.now() + 60 * 1000)) return res.status(400).json({ success: false, message: "Invalid payment date" });
            paidAt = d;
        }
        await PayoutModel.create({
            rider: riderId, amount, method: PAYOUT_METHODS.includes(b.method) ? b.method : 'UPI',
            reference: str(b.reference, 80), note: str(b.note, 200), paidAt, by: actorLabel(req.dbUser)
        });
        const data = await riderPayoutSummary(riderId);
        res.status(201).json({ success: true, message: `₹${amount.toLocaleString('en-IN')} payout recorded`, ...data });
    } catch (err) {
        console.error("Create rider payout error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const deleteRiderPayout = async (req, res) => {
    try {
        const { riderId, payoutId } = req.params;
        if (!isObjectId(riderId) || !isObjectId(payoutId)) return res.status(400).json({ success: false, message: "Invalid payout" });
        const removed = await PayoutModel.findOneAndDelete({ _id: payoutId, rider: riderId });
        if (!removed) return res.status(404).json({ success: false, message: "Payout not found" });
        const data = await riderPayoutSummary(riderId);
        res.status(200).json({ success: true, message: "Payout removed", ...data });
    } catch (err) {
        console.error("Delete rider payout error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Owner / managers                                                   */
/* ------------------------------------------------------------------ */

/** All delivery partners with live status and money owed. */
const listRiders = async (req, res) => {
    try {
        const riders = await UserModel.find({ role: 'delivery', isDeleted: { $ne: true } }).sort({ 'rider.isOnline': -1, name: 1 }).lean();
        const ids = riders.map((r) => r._id);
        const today = startOfTodayIST();
        const [orderRows, payoutRows] = await Promise.all([
            OrderModel.aggregate([
                { $match: { rider: { $in: ids } } },
                {
                    $group: {
                        _id: '$rider',
                        active: { $sum: { $cond: [{ $in: ['$status', RIDER_ACTIVE_STATUSES] }, 1, 0] } },
                        delivered: { $sum: { $cond: [{ $eq: ['$status', 'Delivered'] }, 1, 0] } },
                        todayDelivered: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'Delivered'] }, { $gte: ['$deliveryDate', today] }] }, 1, 0] } },
                        earnings: { $sum: { $cond: [{ $eq: ['$status', 'Delivered'] }, '$riderEarning', 0] } }
                    }
                }
            ]),
            PayoutModel.aggregate([{ $match: { rider: { $in: ids } } }, { $group: { _id: '$rider', paidOut: { $sum: '$amount' } } }])
        ]);
        const byRider = new Map(orderRows.map((r) => [String(r._id), r]));
        const paidBy = new Map(payoutRows.map((r) => [String(r._id), r.paidOut]));
        res.status(200).json({
            success: true,
            riders: riders.map((r) => {
                const s = byRider.get(String(r._id)) || {};
                const earnings = round2(s.earnings);
                const paidOut = round2(paidBy.get(String(r._id)));
                const fresh = r.rider?.locationAt && Date.now() - new Date(r.rider.locationAt).getTime() < LOCATION_FRESH_MS;
                return {
                    _id: r._id,
                    name: r.name,
                    phone: r.phone || '',
                    email: r.email || '',
                    isBlocked: Boolean(r.isBlocked),
                    vehicleType: r.rider?.vehicleType || 'bike',
                    vehicleNumber: r.rider?.vehicleNumber || '',
                    isOnline: Boolean(r.rider?.isOnline),
                    lat: r.rider?.lat ?? null,
                    lng: r.rider?.lng ?? null,
                    locationAt: r.rider?.locationAt || null,
                    locationFresh: Boolean(fresh),
                    lastLoginAt: r.lastLoginAt || null,
                    stats: { active: s.active || 0, delivered: s.delivered || 0, todayDelivered: s.todayDelivered || 0, earnings, paidOut, balanceDue: round2(earnings - paidOut) }
                };
            })
        });
    } catch (err) {
        console.error("List riders error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Owner / manager sends an order to a rider (or takes it back with riderId = null). */
const assignOrderRider = async (req, res) => {
    try {
        const { orderId } = req.params;
        const riderId = req.body?.riderId || null;
        if (!isObjectId(orderId)) return res.status(400).json({ success: false, message: "Invalid order id" });
        if (riderId !== null && !isObjectId(riderId)) return res.status(400).json({ success: false, message: "Invalid delivery partner" });

        const order = await OrderModel.findById(orderId);
        if (!order) return res.status(404).json({ success: false, message: "Order not found" });
        if (['Delivered', 'Cancelled', 'Pending Payment'].includes(order.status)) {
            return res.status(400).json({ success: false, message: `A ${order.status.toLowerCase()} order can't get a delivery partner` });
        }
        if (!order.items.some((i) => i.itemType !== 'membership')) return res.status(400).json({ success: false, message: "Membership orders are not delivered" });
        const by = actorLabel(req.dbUser);

        if (!riderId) {
            if (!order.rider) return res.status(200).json({ success: true, message: "No change", order });
            if (order.status === 'Out for Delivery') return res.status(400).json({ success: false, message: "The rider already picked this order up" });
            releaseRider(order, { by, action: 'unassigned' });
            await order.save();
            return res.status(200).json({ success: true, message: "Delivery partner removed", order });
        }

        const rider = await UserModel.findOne({ _id: riderId, role: 'delivery', isDeleted: { $ne: true } });
        if (!rider) return res.status(404).json({ success: false, message: "Delivery partner not found" });
        if (rider.isBlocked) return res.status(400).json({ success: false, message: "This delivery partner is blocked" });
        if (String(order.rider || '') === String(rider._id)) return res.status(200).json({ success: true, message: "No change", order });
        if (order.status === 'Out for Delivery') return res.status(400).json({ success: false, message: "The order is already on its way" });

        if (order.rider) releaseRider(order, { by, action: 'unassigned' });
        const kitchen = order.kitchen ? await KitchenModel.findById(order.kitchen).lean() : null;
        assignRider(order, rider, { by, action: 'assigned', kitchen });
        await order.save();
        res.status(200).json({ success: true, message: `Assigned to ${rider.name}`, order });
    } catch (err) {
        console.error("Assign rider error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Owner: switch a rider offline (e.g. they forgot) or log them out. */
const setRiderOnline = async (req, res) => {
    try {
        const { riderId } = req.params;
        if (!isObjectId(riderId)) return res.status(400).json({ success: false, message: "Invalid rider" });
        const online = Boolean(req.body?.isOnline);
        const r = await UserModel.findOneAndUpdate(
            { _id: riderId, role: 'delivery' },
            { $set: { 'rider.isOnline': online, ...(online ? { 'rider.onlineSince': new Date() } : {}) } },
            { new: true }
        );
        if (!r) return res.status(404).json({ success: false, message: "Delivery partner not found" });
        if (req.body?.logout) await revokeAllSessions(r._id);
        res.status(200).json({ success: true, message: online ? `${r.name} is online` : `${r.name} is offline` });
    } catch (err) {
        console.error("Set rider online error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

module.exports = {
    getRiderBoard,
    updateRiderStatus,
    updateRiderLocation,
    acceptOrder,
    pickupOrder,
    deliverOrder,
    releaseOrder,
    getMyRiderPayouts,
    listRiders,
    assignOrderRider,
    setRiderOnline,
    listRiderPayouts,
    createRiderPayout,
    deleteRiderPayout
};
