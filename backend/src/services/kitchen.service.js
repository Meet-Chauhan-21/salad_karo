const KitchenModel = require("../models/kitchen.model");
const OrderModel = require("../models/order.model");
const { haversineKm, hasCoords } = require("../utils/geo.utils");

/** Order statuses a kitchen is still working on. */
const ACTIVE_STATUSES = ['Placed', 'Confirmed', 'Processing', 'Preparing', 'Ready', 'Out for Delivery'];

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

/** What a kitchen earns from an order: food subtotal minus the platform commission. */
const kitchenEarning = (subtotal, commissionPercent = 0) => round2((subtotal || 0) * (1 - (commissionPercent || 0) / 100));

/** Current number of open orders per kitchen id. */
const activeLoadByKitchen = async (kitchenIds) => {
    if (!kitchenIds.length) return new Map();
    const rows = await OrderModel.aggregate([
        { $match: { kitchen: { $in: kitchenIds }, status: { $in: ACTIVE_STATUSES } } },
        { $group: { _id: '$kitchen', count: { $sum: 1 } } }
    ]);
    return new Map(rows.map((r) => [String(r._id), r.count]));
};

/**
 * Picks the best kitchen for an order:
 *   1. active + accepting orders + not previously rejected this order
 *   2. covers the delivery pin (service radius, 0 = unlimited; kitchens/orders without a pin always "cover")
 *   3. nearest first, then the one with the fewest open orders
 * Returns { kitchen, distanceKm } or null when no kitchen can take it (owner assigns manually).
 */
const pickKitchen = async (order) => {
    const exclude = (order.rejectedKitchens || []).map(String);
    const kitchens = (await KitchenModel.find({ isActive: true, isAccepting: true }).lean())
        .filter((k) => !exclude.includes(String(k._id)));
    if (!kitchens.length) return null;

    const lat = order.deliveryLocation?.lat;
    const lng = order.deliveryLocation?.lng;
    const loads = await activeLoadByKitchen(kitchens.map((k) => k._id));

    const candidates = kitchens
        .map((k) => {
            const distanceKm = hasCoords(lat, lng) && hasCoords(k.lat, k.lng) ? haversineKm(k.lat, k.lng, lat, lng) : null;
            const covers = !k.serviceRadiusKm || distanceKm === null || distanceKm <= k.serviceRadiusKm;
            return { kitchen: k, distanceKm, covers, load: loads.get(String(k._id)) || 0 };
        })
        .filter((c) => c.covers)
        .sort((a, b) => {
            if (a.distanceKm !== null && b.distanceKm !== null && Math.abs(a.distanceKm - b.distanceKm) > 0.3) return a.distanceKm - b.distanceKm;
            if (a.distanceKm === null && b.distanceKm !== null) return 1;
            if (b.distanceKm === null && a.distanceKm !== null) return -1;
            return a.load - b.load;
        });

    return candidates[0] || null;
};

/** Sets (or clears) the kitchen on an order document and records it in the kitchen log. Does not save. */
const setKitchen = (order, kitchen, { by = 'system', action, distanceKm } = {}) => {
    const previous = order.kitchen ? String(order.kitchen) : null;
    order.kitchen = kitchen ? kitchen._id : null;
    order.kitchenName = kitchen ? kitchen.name : '';
    order.kitchenAssignedAt = kitchen ? new Date() : undefined;
    order.kitchenDistanceKm = kitchen && distanceKm != null ? round1(distanceKm) : undefined;
    order.kitchenLog.push({
        kitchen: kitchen ? kitchen._id : null,
        kitchenName: kitchen ? kitchen.name : '',
        action: action || (kitchen ? (previous ? 'reassigned' : 'assigned') : 'unassigned'),
        by
    });
};

/**
 * Auto-assigns a freshly placed order. Never throws — a routing problem must not fail the checkout;
 * the order simply stays "Unassigned" for the owner.
 */
const autoAssignKitchen = async (order) => {
    try {
        if (order.kitchen) return order;
        const hasFood = (order.items || []).some((i) => i.itemType !== 'membership');
        if (!hasFood) return order;
        const pick = await pickKitchen(order);
        if (!pick) return order;
        setKitchen(order, pick.kitchen, { by: 'auto', distanceKm: pick.distanceKm });
        await order.save();
    } catch (err) {
        console.error("Kitchen auto-assign failed:", err.message);
    }
    return order;
};

module.exports = {
    ACTIVE_STATUSES,
    kitchenEarning,
    activeLoadByKitchen,
    pickKitchen,
    setKitchen,
    autoAssignKitchen
};
