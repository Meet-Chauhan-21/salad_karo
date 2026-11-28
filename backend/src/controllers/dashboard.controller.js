const mongoose = require("mongoose");
const UserModel = require("../models/user.model");
const OrderModel = require("../models/order.model");
const SaladModel = require("../models/salad.model");
const KitchenModel = require("../models/kitchen.model");
const PayoutModel = require("../models/payout.model");
const { customerFilter } = require("./customer.controller");
const { STAFF_ROLES } = require("./staff.controller");
const { ACTIVE_STATUSES, kitchenEarning } = require("../services/kitchen.service");

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const round2 = (n) => Math.round((n || 0) * 100) / 100;

/** Start of "today" in India, as a UTC Date. */
const startOfTodayIST = () => {
    const nowIst = new Date(Date.now() + IST_OFFSET_MS);
    return new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate()) - IST_OFFSET_MS);
};

const revenueMatch = {
    status: { $nin: ['Pending Payment', 'Cancelled'] },
    $or: [{ paymentStatus: 'Paid' }, { paymentMethod: 'COD', status: 'Delivered' }]
};

const SALES = { status: { $nin: ['Pending Payment', 'Cancelled'] } };

/** Dashboard period from ?range= (days). 1 = today only (compared with yesterday). */
const readRange = (req) => {
    const n = Number(req.query?.range);
    const range = [1, 7, 30, 90].includes(n) ? n : 7;
    const today = startOfTodayIST();
    const curStart = new Date(today.getTime() - (range - 1) * DAY_MS);
    const prevStart = new Date(curStart.getTime() - range * DAY_MS);
    return { range, curStart, prevStart };
};

/** One row per IST day from `start` for `days` days, missing days filled with zero. */
const dailySeries = async (match, valueField, start, days) => {
    const end = new Date(start.getTime() + days * DAY_MS);
    const rows = await OrderModel.aggregate([
        { $match: { ...match, ...SALES, orderDate: { $gte: start, $lt: end } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$orderDate', timezone: '+05:30' } }, revenue: { $sum: valueField }, orders: { $sum: 1 } } }
    ]);
    return Array.from({ length: days }, (_, i) => {
        const key = new Date(start.getTime() + i * DAY_MS + IST_OFFSET_MS).toISOString().slice(0, 10);
        const hit = rows.find((r) => r._id === key);
        return { date: key, revenue: round2(hit?.revenue), orders: hit?.orders || 0 };
    });
};

/** Current period, with the previous period of the same length alongside (for "vs last period"). */
const dailyWithPrevious = async (match, valueField, { range, curStart, prevStart }) => {
    const [cur, prev] = await Promise.all([dailySeries(match, valueField, curStart, range), dailySeries(match, valueField, prevStart, range)]);
    return cur.map((d, i) => ({ ...d, prevRevenue: prev[i]?.revenue || 0, prevOrders: prev[i]?.orders || 0 }));
};

/** Orders per hour of the day (IST) in the period — "peak hours". */
const hourlySeries = async (match, valueField, from) => {
    const rows = await OrderModel.aggregate([
        { $match: { ...match, ...SALES, orderDate: { $gte: from } } },
        { $group: { _id: { $hour: { date: '$orderDate', timezone: '+05:30' } }, orders: { $sum: 1 }, revenue: { $sum: valueField } } }
    ]);
    return Array.from({ length: 24 }, (_, h) => {
        const hit = rows.find((r) => r._id === h);
        return { hour: h, orders: hit?.orders || 0, revenue: round2(hit?.revenue) };
    });
};

const paymentSplit = async (match, from) => {
    const rows = await OrderModel.aggregate([
        { $match: { ...match, ...SALES, orderDate: { $gte: from } } },
        { $group: { _id: '$paymentMethod', orders: { $sum: 1 }, revenue: { $sum: '$total' } } }
    ]);
    const pick = (m) => rows.find((r) => r._id === m) || {};
    return [
        { method: 'Online', orders: pick('Razorpay').orders || 0, revenue: round2(pick('Razorpay').revenue) },
        { method: 'Cash on delivery', orders: pick('COD').orders || 0, revenue: round2(pick('COD').revenue) }
    ];
};

/** Revenue / orders / average order value for the current and previous period. */
const periodTotals = async (match, valueField, { curStart, prevStart }) => {
    const sum = async (from, to) => {
        const [r] = await OrderModel.aggregate([
            { $match: { ...match, ...SALES, orderDate: { $gte: from, ...(to ? { $lt: to } : {}) } } },
            { $group: { _id: null, revenue: { $sum: valueField }, orders: { $sum: 1 } } }
        ]);
        const revenue = round2(r?.revenue);
        const orders = r?.orders || 0;
        return { revenue, orders, aov: orders ? round2(revenue / orders) : 0 };
    };
    const [cur, prev] = await Promise.all([sum(curStart), sum(prevStart, curStart)]);
    return { ...cur, prev };
};

const topItemsFor = (match, from) => OrderModel.aggregate([
    { $match: { ...match, ...SALES, ...(from ? { orderDate: { $gte: from } } : {}) } },
    { $unwind: '$items' },
    { $match: { 'items.itemType': { $ne: 'membership' } } },
    { $group: { _id: '$items.name', quantity: { $sum: '$items.quantity' }, revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } } } },
    { $sort: { quantity: -1 } },
    { $limit: 5 }
]);

const RECENT_FIELDS = 'userName userEmail total subtotal status paymentMethod paymentStatus orderDate items kitchen kitchenName';

/* ------------------------------------------------------------------ */
/*  Kitchen partner dashboard                                          */
/* ------------------------------------------------------------------ */
const kitchenDashboard = async (req, res) => {
    const kitchen = await KitchenModel.findById(req.kitchenId).lean();
    if (!kitchen) return res.status(404).json({ success: false, message: "Your kitchen was not found. Please contact the owner." });

    const kid = new mongoose.Types.ObjectId(req.kitchenId);
    const scope = { kitchen: kid };
    const period = readRange(req);
    const today = startOfTodayIST();
    const weekStart = new Date(today.getTime() - 6 * DAY_MS);

    const [statusAgg, todayAgg, deliveredAgg, weekDelivered, daily, topItems, recentOrders] = await Promise.all([
        OrderModel.aggregate([{ $match: { ...scope, status: { $in: ACTIVE_STATUSES } } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
        OrderModel.aggregate([
            { $match: { ...scope, orderDate: { $gte: today }, status: { $nin: ['Pending Payment', 'Cancelled'] } } },
            { $group: { _id: null, count: { $sum: 1 }, subtotal: { $sum: '$subtotal' } } }
        ]),
        OrderModel.aggregate([{ $match: { ...scope, status: 'Delivered' } }, { $group: { _id: null, count: { $sum: 1 }, subtotal: { $sum: '$subtotal' } } }]),
        OrderModel.aggregate([{ $match: { ...scope, status: 'Delivered', orderDate: { $gte: weekStart } } }, { $group: { _id: null, count: { $sum: 1 }, subtotal: { $sum: '$subtotal' } } }]),
        dailyWithPrevious(scope, '$subtotal', period),
        topItemsFor(scope, period.curStart),
        OrderModel.find({ ...scope, status: { $ne: 'Pending Payment' } }).sort({ orderDate: -1 }).limit(8).select(RECENT_FIELDS).lean()
    ]);

    const statusCounts = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));
    const [deliveredTodayAgg] = await OrderModel.aggregate([
        { $match: { ...scope, status: 'Delivered', orderDate: { $gte: today } } },
        { $group: { _id: null, count: { $sum: 1 }, subtotal: { $sum: '$subtotal' } } }
    ]);
    const commission = kitchen.commissionPercent || 0;
    const [paidAgg] = await PayoutModel.aggregate([{ $match: { kitchen: kid } }, { $group: { _id: null, paid: { $sum: '$amount' } } }]);
    const totalEarnings = kitchenEarning(deliveredAgg[0]?.subtotal, commission);

    res.status(200).json({
        success: true,
        role: 'kitchen',
        kitchen: {
            _id: kitchen._id, name: kitchen.name, code: kitchen.code, isActive: kitchen.isActive, isAccepting: kitchen.isAccepting,
            commissionPercent: commission, serviceRadiusKm: kitchen.serviceRadiusKm, address: kitchen.address, phone: kitchen.phone
        },
        stats: {
            newOrders: statusCounts['Placed'] || 0,
            activeOrders: ACTIVE_STATUSES.reduce((s, k) => s + (statusCounts[k] || 0), 0),
            todayOrders: todayAgg[0]?.count || 0,
            todayRevenue: round2(todayAgg[0]?.subtotal),
            deliveredToday: deliveredTodayAgg?.count || 0,
            deliveredOrders: deliveredAgg[0]?.count || 0,
            todayEarnings: kitchenEarning(deliveredTodayAgg?.subtotal, commission),
            weekEarnings: kitchenEarning(weekDelivered[0]?.subtotal, commission),
            totalEarnings,
            paidOut: round2(paidAgg?.paid),
            balanceDue: round2(totalEarnings - (paidAgg?.paid || 0))
        },
        statusCounts,
        range: period.range,
        daily: daily.map((d) => ({ ...d, revenue: kitchenEarning(d.revenue, commission), prevRevenue: kitchenEarning(d.prevRevenue, commission) })),
        hourly: await hourlySeries(scope, '$subtotal', period.curStart),
        topItems: topItems.map((t) => ({ name: t._id, quantity: t.quantity, revenue: round2(t.revenue) })),
        recentOrders
    });
};

/* ------------------------------------------------------------------ */
/*  Owner / manager dashboard                                          */
/* ------------------------------------------------------------------ */
const storeDashboard = async (req, res) => {
    const today = startOfTodayIST();
    const thirtyDaysAgo = new Date(today.getTime() - 29 * DAY_MS);
    const period = readRange(req);

    const [
        revenueAgg, todayAgg, statusAgg, totalUsers, newUsers30d, activeMembers, saladCounts,
        daily, topItems, recentOrders, staffCount, unassignedOrders, kitchens, kitchenAgg, ratingAgg, payoutAgg
    ] = await Promise.all([
        OrderModel.aggregate([{ $match: revenueMatch }, { $group: { _id: null, total: { $sum: '$total' }, count: { $sum: 1 } } }]),
        OrderModel.aggregate([
            { $match: { orderDate: { $gte: today }, status: { $nin: ['Pending Payment'] } } },
            { $group: { _id: null, count: { $sum: 1 }, total: { $sum: { $cond: [{ $ne: ['$status', 'Cancelled'] }, '$total', 0] } } } }
        ]),
        OrderModel.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
        UserModel.countDocuments(customerFilter),
        UserModel.countDocuments({ ...customerFilter, createdAt: { $gte: thirtyDaysAgo } }),
        UserModel.countDocuments({ ...customerFilter, membershipStatus: 'Active', $and: [{ $or: [{ membershipEndDate: null }, { membershipEndDate: { $gt: new Date() } }] }] }),
        SaladModel.aggregate([{ $group: { _id: '$isActive', count: { $sum: 1 } } }]),
        dailyWithPrevious({}, '$total', period),
        topItemsFor({}, period.curStart),
        OrderModel.find({ status: { $ne: 'Pending Payment' } }).sort({ orderDate: -1 }).limit(8).select(RECENT_FIELDS).lean(),
        UserModel.countDocuments({ role: { $in: STAFF_ROLES }, isDeleted: { $ne: true } }),
        OrderModel.countDocuments({ kitchen: null, status: { $in: ACTIVE_STATUSES }, 'items.itemType': 'salad' }),
        KitchenModel.find().sort({ name: 1 }).select('name code isActive isAccepting commissionPercent').lean(),
        OrderModel.aggregate([
            { $match: { kitchen: { $ne: null }, status: { $nin: ['Pending Payment'] } } },
            {
                $group: {
                    _id: '$kitchen',
                    activeOrders: { $sum: { $cond: [{ $in: ['$status', ACTIVE_STATUSES] }, 1, 0] } },
                    todayOrders: { $sum: { $cond: [{ $and: [{ $gte: ['$orderDate', today] }, { $ne: ['$status', 'Cancelled'] }] }, 1, 0] } },
                    todayRevenue: { $sum: { $cond: [{ $and: [{ $gte: ['$orderDate', today] }, { $ne: ['$status', 'Cancelled'] }] }, '$subtotal', 0] } },
                    deliveredOrders: { $sum: { $cond: [{ $eq: ['$status', 'Delivered'] }, 1, 0] } },
                    deliveredSubtotal: { $sum: { $cond: [{ $eq: ['$status', 'Delivered'] }, '$subtotal', 0] } }
                }
            }
        ]),
        OrderModel.aggregate([{ $match: { 'rating.stars': { $gte: 1 } } }, { $group: { _id: null, avg: { $avg: '$rating.stars' }, count: { $sum: 1 } } }]),
        PayoutModel.aggregate([{ $group: { _id: '$kitchen', paid: { $sum: '$amount' } } }])
    ]);
    const paidByKitchen = new Map(payoutAgg.map((p) => [String(p._id), p.paid]));
    const [totals, hourly, payments, newCustomers, prevNewCustomers] = await Promise.all([
        periodTotals({}, '$total', period),
        hourlySeries({}, '$total', period.curStart),
        paymentSplit({}, period.curStart),
        UserModel.countDocuments({ ...customerFilter, createdAt: { $gte: period.curStart } }),
        UserModel.countDocuments({ ...customerFilter, createdAt: { $gte: period.prevStart, $lt: period.curStart } })
    ]);

    const statusCounts = Object.fromEntries(statusAgg.map((s) => [s._id || 'Unknown', s.count]));
    const byKitchen = new Map(kitchenAgg.map((k) => [String(k._id), k]));
    const activeSalads = saladCounts.find((s) => s._id === true)?.count || 0;
    const inactiveSalads = saladCounts.filter((s) => s._id !== true).reduce((a, s) => a + s.count, 0);

    res.status(200).json({
        success: true,
        role: req.user.role,
        stats: {
            totalRevenue: round2(revenueAgg[0]?.total),
            paidOrders: revenueAgg[0]?.count || 0,
            todayOrders: todayAgg[0]?.count || 0,
            todayRevenue: round2(todayAgg[0]?.total),
            activeOrders: ACTIVE_STATUSES.reduce((s, k) => s + (statusCounts[k] || 0), 0),
            deliveredOrders: statusCounts['Delivered'] || 0,
            cancelledOrders: statusCounts['Cancelled'] || 0,
            totalOrders: Object.entries(statusCounts).filter(([k]) => k !== 'Pending Payment').reduce((s, [, v]) => s + v, 0),
            totalUsers,
            newUsers30d,
            activeMembers,
            activeSalads,
            inactiveSalads,
            adminCount: staffCount,
            unassignedOrders,
            kitchens: kitchens.length,
            kitchensOpen: kitchens.filter((k) => k.isActive && k.isAccepting).length,
            avgRating: ratingAgg[0]?.avg ? Math.round(ratingAgg[0].avg * 10) / 10 : 0,
            ratingsCount: ratingAgg[0]?.count || 0
        },
        statusCounts,
        range: period.range,
        period: { ...totals, newCustomers, prev: { ...totals.prev, newCustomers: prevNewCustomers } },
        daily,
        hourly,
        payments,
        topItems: topItems.map((t) => ({ name: t._id, quantity: t.quantity, revenue: round2(t.revenue) })),
        recentOrders,
        kitchens: kitchens.map((k) => {
            const s = byKitchen.get(String(k._id)) || {};
            return {
                _id: k._id,
                name: k.name,
                code: k.code,
                isActive: k.isActive,
                isAccepting: k.isAccepting,
                activeOrders: s.activeOrders || 0,
                todayOrders: s.todayOrders || 0,
                todayRevenue: round2(s.todayRevenue),
                deliveredOrders: s.deliveredOrders || 0,
                earnings: kitchenEarning(s.deliveredSubtotal, k.commissionPercent),
                balanceDue: round2(kitchenEarning(s.deliveredSubtotal, k.commissionPercent) - (paidByKitchen.get(String(k._id)) || 0))
            };
        })
    });
};

const getDashboard = async (req, res) => {
    try {
        if (req.user.role === 'kitchen') return await kitchenDashboard(req, res);
        return await storeDashboard(req, res);
    } catch (err) {
        console.error("Dashboard error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

module.exports = { getDashboard };
