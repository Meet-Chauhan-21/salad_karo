const mongoose = require("mongoose");
const KitchenModel = require("../models/kitchen.model");
const OrderModel = require("../models/order.model");
const UserModel = require("../models/user.model");
const PayoutModel = require("../models/payout.model");
const { str, toNumberOrNull, isObjectId, normalizePhone, isValidPhone } = require("../utils/validate.utils");
const { ACTIVE_STATUSES, kitchenEarning } = require("../services/kitchen.service");
const { actorLabel } = require("../utils/actor.utils");

const round2 = (n) => Math.round((n || 0) * 100) / 100;

const kitchenView = (k, stats = {}, members = []) => ({
    _id: k._id,
    name: k.name,
    code: k.code || '',
    ownerName: k.ownerName || '',
    phone: k.phone || '',
    address: k.address || '',
    area: k.area || '',
    city: k.city || '',
    lat: k.lat ?? null,
    lng: k.lng ?? null,
    serviceRadiusKm: k.serviceRadiusKm || 0,
    commissionPercent: k.commissionPercent || 0,
    isActive: k.isActive !== false,
    isAccepting: k.isAccepting !== false,
    notes: k.notes || '',
    createdAt: k.createdAt,
    members: members.map((m) => ({ _id: m._id, name: m.name, email: m.email, phone: m.phone || '', isBlocked: Boolean(m.isBlocked), lastLoginAt: m.lastLoginAt || null })),
    stats: {
        activeOrders: stats.activeOrders || 0,
        todayOrders: stats.todayOrders || 0,
        todayRevenue: round2(stats.todayRevenue),
        totalOrders: stats.totalOrders || 0,
        deliveredOrders: stats.deliveredOrders || 0,
        revenue: round2(stats.deliveredSubtotal),
        earnings: kitchenEarning(stats.deliveredSubtotal, k.commissionPercent),
        paidOut: round2(stats.paidOut),
        balanceDue: round2(kitchenEarning(stats.deliveredSubtotal, k.commissionPercent) - (stats.paidOut || 0)),
        lastPayoutAt: stats.lastPayoutAt || null
    }
});

const startOfTodayIST = () => {
    const off = 5.5 * 60 * 60 * 1000;
    const n = new Date(Date.now() + off);
    return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) - off);
};

const statsByKitchen = async (ids) => {
    if (!ids.length) return new Map();
    const today = startOfTodayIST();
    const rows = await OrderModel.aggregate([
        { $match: { kitchen: { $in: ids }, status: { $ne: 'Pending Payment' } } },
        {
            $group: {
                _id: '$kitchen',
                totalOrders: { $sum: { $cond: [{ $ne: ['$status', 'Cancelled'] }, 1, 0] } },
                activeOrders: { $sum: { $cond: [{ $in: ['$status', ACTIVE_STATUSES] }, 1, 0] } },
                todayOrders: { $sum: { $cond: [{ $and: [{ $gte: ['$orderDate', today] }, { $ne: ['$status', 'Cancelled'] }] }, 1, 0] } },
                todayRevenue: { $sum: { $cond: [{ $and: [{ $gte: ['$orderDate', today] }, { $ne: ['$status', 'Cancelled'] }] }, '$subtotal', 0] } },
                deliveredOrders: { $sum: { $cond: [{ $eq: ['$status', 'Delivered'] }, 1, 0] } },
                deliveredSubtotal: { $sum: { $cond: [{ $eq: ['$status', 'Delivered'] }, '$subtotal', 0] } }
            }
        }
    ]);
    const paid = await PayoutModel.aggregate([
        { $match: { kitchen: { $in: ids } } },
        { $group: { _id: '$kitchen', paidOut: { $sum: '$amount' }, lastPayoutAt: { $max: '$paidAt' } } }
    ]);
    const map = new Map(rows.map((r) => [String(r._id), r]));
    paid.forEach((p) => map.set(String(p._id), { ...(map.get(String(p._id)) || {}), paidOut: p.paidOut, lastPayoutAt: p.lastPayoutAt }));
    return map;
};

/** Reads + validates kitchen fields from the request body. Returns { data } or { error }. */
const readKitchenBody = (b, { partial = false } = {}) => {
    const data = {};
    if (!partial || b.name !== undefined) {
        const name = str(b.name, 80);
        if (name.length < 2) return { error: "Kitchen name is required" };
        data.name = name;
    }
    if (b.code !== undefined) data.code = str(b.code, 8).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (b.ownerName !== undefined) data.ownerName = str(b.ownerName, 80);
    if (b.phone !== undefined) {
        const phone = normalizePhone(b.phone);
        if (phone && !isValidPhone(phone)) return { error: "Enter a valid 10-digit mobile number" };
        data.phone = phone;
    }
    for (const [k, max] of [['address', 300], ['area', 120], ['city', 80], ['notes', 500]]) {
        if (b[k] !== undefined) data[k] = str(b[k], max);
    }
    if (b.lat !== undefined || b.lng !== undefined) {
        const lat = toNumberOrNull(b.lat);
        const lng = toNumberOrNull(b.lng);
        if ((lat === null) !== (lng === null)) return { error: "Set both latitude and longitude, or neither" };
        if (lat !== null && (lat < -90 || lat > 90 || lng < -180 || lng > 180)) return { error: "Invalid map location" };
        data.lat = lat;
        data.lng = lng;
    }
    for (const [k, min, max] of [['serviceRadiusKm', 0, 100], ['commissionPercent', 0, 100]]) {
        if (b[k] !== undefined) {
            const n = toNumberOrNull(b[k]);
            if (n === null || n < min || n > max) return { error: `${k === 'serviceRadiusKm' ? 'Delivery radius' : 'Commission'} must be between ${min} and ${max}` };
            data[k] = n;
        }
    }
    if (b.isActive !== undefined) data.isActive = Boolean(b.isActive);
    if (b.isAccepting !== undefined) data.isAccepting = Boolean(b.isAccepting);
    return { data };
};

/* ------------------------------------------------------------------ */
/*  Owner / manager                                                    */
/* ------------------------------------------------------------------ */

const listKitchens = async (req, res) => {
    try {
        const kitchens = await KitchenModel.find().sort({ isActive: -1, name: 1 }).lean();
        const ids = kitchens.map((k) => k._id);
        const [stats, members] = await Promise.all([
            statsByKitchen(ids),
            UserModel.find({ role: 'kitchen', kitchen: { $in: ids }, isDeleted: { $ne: true } }).select('name email phone isBlocked lastLoginAt kitchen').lean()
        ]);
        res.status(200).json({
            success: true,
            kitchens: kitchens.map((k) => kitchenView(k, stats.get(String(k._id)), members.filter((m) => String(m.kitchen) === String(k._id))))
        });
    } catch (err) {
        console.error("List kitchens error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const createKitchen = async (req, res) => {
    try {
        const { data, error } = readKitchenBody(req.body || {});
        if (error) return res.status(400).json({ success: false, message: error });
        if (await KitchenModel.exists({ name: new RegExp(`^${data.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') })) {
            return res.status(409).json({ success: false, message: "A kitchen with this name already exists" });
        }
        const kitchen = await KitchenModel.create(data);
        res.status(201).json({ success: true, message: "Kitchen added", kitchen: kitchenView(kitchen.toObject()) });
    } catch (err) {
        console.error("Create kitchen error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const updateKitchen = async (req, res) => {
    try {
        const { kitchenId } = req.params;
        if (!isObjectId(kitchenId)) return res.status(400).json({ success: false, message: "Invalid kitchen id" });
        const { data, error } = readKitchenBody(req.body || {}, { partial: true });
        if (error) return res.status(400).json({ success: false, message: error });
        const kitchen = await KitchenModel.findByIdAndUpdate(kitchenId, { $set: data }, { new: true, runValidators: true }).lean();
        if (!kitchen) return res.status(404).json({ success: false, message: "Kitchen not found" });

        // Keep the denormalised name on open orders in sync
        if (data.name) await OrderModel.updateMany({ kitchen: kitchen._id, status: { $in: ACTIVE_STATUSES } }, { $set: { kitchenName: kitchen.name } });

        const [stats, members] = await Promise.all([
            statsByKitchen([kitchen._id]),
            UserModel.find({ role: 'kitchen', kitchen: kitchen._id, isDeleted: { $ne: true } }).select('name email phone isBlocked lastLoginAt').lean()
        ]);
        res.status(200).json({ success: true, message: "Kitchen updated", kitchen: kitchenView(kitchen, stats.get(String(kitchen._id)), members) });
    } catch (err) {
        console.error("Update kitchen error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Only kitchens without any order history can be deleted; otherwise disable them. */
const deleteKitchen = async (req, res) => {
    try {
        const { kitchenId } = req.params;
        if (!isObjectId(kitchenId)) return res.status(400).json({ success: false, message: "Invalid kitchen id" });
        if (await OrderModel.exists({ kitchen: kitchenId })) {
            return res.status(400).json({ success: false, message: "This kitchen has order history. Turn it off instead of deleting it." });
        }
        const kitchen = await KitchenModel.findByIdAndDelete(kitchenId);
        if (!kitchen) return res.status(404).json({ success: false, message: "Kitchen not found" });
        await UserModel.updateMany({ kitchen: kitchen._id }, { $set: { kitchen: null } });
        await PayoutModel.deleteMany({ kitchen: kitchen._id });
        res.status(200).json({ success: true, message: "Kitchen deleted" });
    } catch (err) {
        console.error("Delete kitchen error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Kitchen partner: own kitchen                                       */
/* ------------------------------------------------------------------ */

const getMyKitchen = async (req, res) => {
    try {
        const kitchen = await KitchenModel.findById(req.kitchenId).lean();
        if (!kitchen) return res.status(404).json({ success: false, message: "Kitchen not found" });
        const stats = await statsByKitchen([new mongoose.Types.ObjectId(req.kitchenId)]);
        res.status(200).json({ success: true, kitchen: kitchenView(kitchen, stats.get(String(kitchen._id))) });
    } catch (err) {
        console.error("Get my kitchen error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** A partner can open/close their kitchen and update its contact number. Everything else is set by the owner. */
const updateMyKitchen = async (req, res) => {
    try {
        const b = req.body || {};
        const update = {};
        if (b.isAccepting !== undefined) update.isAccepting = Boolean(b.isAccepting);
        if (b.phone !== undefined) {
            const phone = normalizePhone(b.phone);
            if (phone && !isValidPhone(phone)) return res.status(400).json({ success: false, message: "Enter a valid 10-digit mobile number" });
            update.phone = phone;
        }
        if (!Object.keys(update).length) return res.status(400).json({ success: false, message: "Nothing to update" });
        const kitchen = await KitchenModel.findByIdAndUpdate(req.kitchenId, { $set: update }, { new: true }).lean();
        if (!kitchen) return res.status(404).json({ success: false, message: "Kitchen not found" });
        const message = update.isAccepting === undefined ? "Saved" : update.isAccepting ? "You are now accepting orders" : "Kitchen paused — no new orders will be sent to you";
        res.status(200).json({ success: true, message, kitchen: kitchenView(kitchen) });
    } catch (err) {
        console.error("Update my kitchen error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Payouts (owner pays the partner kitchen)                           */
/* ------------------------------------------------------------------ */

const PAYOUT_METHODS = ['UPI', 'Bank transfer', 'Cash', 'Other'];

const payoutView = (p) => ({ _id: p._id, amount: p.amount, method: p.method, reference: p.reference || '', note: p.note || '', paidAt: p.paidAt, by: p.by || '' });

const payoutSummary = async (kitchenId) => {
    const kitchen = await KitchenModel.findById(kitchenId).lean();
    if (!kitchen) return null;
    const [stats, payouts] = await Promise.all([
        statsByKitchen([kitchen._id]),
        PayoutModel.find({ kitchen: kitchen._id }).sort({ paidAt: -1 }).limit(200).lean()
    ]);
    const view = kitchenView(kitchen, stats.get(String(kitchen._id)));
    return {
        kitchen: { _id: view._id, name: view.name, commissionPercent: view.commissionPercent },
        summary: {
            earnings: view.stats.earnings,
            paidOut: view.stats.paidOut,
            balanceDue: view.stats.balanceDue,
            deliveredOrders: view.stats.deliveredOrders,
            lastPayoutAt: view.stats.lastPayoutAt
        },
        payouts: payouts.map(payoutView)
    };
};

/** Owner / managers: payout history of one kitchen. */
const listPayouts = async (req, res) => {
    try {
        const { kitchenId } = req.params;
        if (!isObjectId(kitchenId)) return res.status(400).json({ success: false, message: "Invalid kitchen id" });
        const data = await payoutSummary(kitchenId);
        if (!data) return res.status(404).json({ success: false, message: "Kitchen not found" });
        res.status(200).json({ success: true, ...data });
    } catch (err) {
        console.error("List payouts error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Owner records money sent to a kitchen. */
const createPayout = async (req, res) => {
    try {
        const { kitchenId } = req.params;
        if (!isObjectId(kitchenId)) return res.status(400).json({ success: false, message: "Invalid kitchen id" });
        if (!(await KitchenModel.exists({ _id: kitchenId }))) return res.status(404).json({ success: false, message: "Kitchen not found" });
        const b = req.body || {};
        const amount = round2(toNumberOrNull(b.amount));
        if (!amount || amount < 1 || amount > 10000000) return res.status(400).json({ success: false, message: "Enter the amount paid" });
        const method = PAYOUT_METHODS.includes(b.method) ? b.method : 'UPI';
        let paidAt = new Date();
        if (b.paidAt) {
            const d = new Date(b.paidAt);
            if (Number.isNaN(d.getTime()) || d > new Date(Date.now() + 60 * 1000)) return res.status(400).json({ success: false, message: "Invalid payment date" });
            paidAt = d;
        }
        await PayoutModel.create({ kitchen: kitchenId, amount, method, reference: str(b.reference, 80), note: str(b.note, 200), paidAt, by: actorLabel(req.dbUser) });
        const data = await payoutSummary(kitchenId);
        res.status(201).json({ success: true, message: `₹${amount.toLocaleString('en-IN')} payout recorded`, ...data });
    } catch (err) {
        console.error("Create payout error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const deletePayout = async (req, res) => {
    try {
        const { kitchenId, payoutId } = req.params;
        if (!isObjectId(kitchenId) || !isObjectId(payoutId)) return res.status(400).json({ success: false, message: "Invalid payout" });
        const removed = await PayoutModel.findOneAndDelete({ _id: payoutId, kitchen: kitchenId });
        if (!removed) return res.status(404).json({ success: false, message: "Payout not found" });
        const data = await payoutSummary(kitchenId);
        res.status(200).json({ success: true, message: "Payout removed", ...data });
    } catch (err) {
        console.error("Delete payout error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Kitchen partner: what they earned, what they've been paid and what is still due. */
const getMyPayouts = async (req, res) => {
    try {
        const data = await payoutSummary(req.kitchenId);
        if (!data) return res.status(404).json({ success: false, message: "Kitchen not found" });
        res.status(200).json({ success: true, ...data });
    } catch (err) {
        console.error("My payouts error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

module.exports = {
    listPayouts,
    createPayout,
    deletePayout,
    getMyPayouts,
    listKitchens,
    createKitchen,
    updateKitchen,
    deleteKitchen,
    getMyKitchen,
    updateMyKitchen
};
