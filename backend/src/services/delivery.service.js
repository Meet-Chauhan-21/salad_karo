const crypto = require("crypto");
const { haversineKm, hasCoords } = require("../utils/geo.utils");

/**
 * Delivery partner (rider) helpers.
 *
 * Flow: kitchen accepts → (Preparing / Ready) online riders near the kitchen see the order in
 * "New delivery requests" and accept it (first come, first served), or the owner assigns one.
 * The rider picks it up ("Out for Delivery"), shares live location, and marks it delivered with
 * the 4-digit code the customer reads out at the door.
 */

/** Orders a rider can pick up from the pool. */
const POOL_STATUSES = ['Confirmed', 'Preparing', 'Ready', 'Processing'];
/** Orders still in a rider's hands. */
const RIDER_ACTIVE_STATUSES = ['Confirmed', 'Preparing', 'Ready', 'Processing', 'Out for Delivery'];
/** A rider can carry this many orders at once. */
const MAX_ACTIVE_PER_RIDER = 3;

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round((n || 0) * 100) / 100;

/** 4-digit door code (never starts with 0 so it reads well on the phone). */
const generateDeliveryOtp = () => String(crypto.randomInt(1000, 10000));

/** Kitchen → customer distance in km, when both pins are known. */
const tripDistanceKm = (order, kitchen) => {
    const lat = order.deliveryLocation?.lat;
    const lng = order.deliveryLocation?.lng;
    if (kitchen && hasCoords(kitchen.lat, kitchen.lng) && hasCoords(lat, lng)) return round1(haversineKm(kitchen.lat, kitchen.lng, lat, lng));
    if (Number.isFinite(order.riderDistanceKm)) return order.riderDistanceKm;
    if (Number.isFinite(order.kitchenDistanceKm)) return order.kitchenDistanceKm;
    return null;
};

/** Rider pay for one delivered order: base pay + per-km pay (Store settings). */
const riderEarningFor = (order, settings) => {
    const base = Number(settings?.riderBasePay) || 0;
    const perKm = Number(settings?.riderPerKmPay) || 0;
    const km = Number.isFinite(order.riderDistanceKm) ? order.riderDistanceKm
        : Number.isFinite(order.kitchenDistanceKm) ? order.kitchenDistanceKm : 0;
    return round2(base + perKm * km);
};

/** Puts a rider on an order (does not save). */
const assignRider = (order, rider, { by = 'system', action = 'assigned', kitchen = null } = {}) => {
    order.rider = rider._id;
    order.riderName = rider.name || 'Delivery partner';
    order.riderPhone = rider.phone || '';
    order.riderAssignedAt = new Date();
    const km = tripDistanceKm(order, kitchen);
    if (km !== null) order.riderDistanceKm = km;
    order.riderLog.push({ rider: rider._id, riderName: order.riderName, action, by });
};

/** Takes the rider off an order before pickup (does not save). */
const releaseRider = (order, { by = 'system', action = 'released' } = {}) => {
    if (!order.rider) return;
    order.riderLog.push({ rider: order.rider, riderName: order.riderName, action, by });
    order.rider = null;
    order.riderName = '';
    order.riderPhone = '';
    order.riderAssignedAt = undefined;
    order.riderLocation = undefined;
};

module.exports = {
    POOL_STATUSES,
    RIDER_ACTIVE_STATUSES,
    MAX_ACTIVE_PER_RIDER,
    generateDeliveryOtp,
    tripDistanceKm,
    riderEarningFor,
    assignRider,
    releaseRider
};
