const CouponModel = require("../models/coupon.model");
const OrderModel = require("../models/order.model");

const round2 = (n) => Math.round((n || 0) * 100) / 100;
const COUNTED = { $nin: ['Cancelled', 'Pending Payment'] };

const autoTitle = (c) => {
    if (c.type === 'free_delivery') return 'Free delivery';
    if (c.type === 'flat') return `₹${c.value} OFF`;
    return `${c.value}% OFF${c.maxDiscount ? ` up to ₹${c.maxDiscount}` : ''}`;
};

const autoDescription = (c) => {
    const parts = [];
    parts.push(c.minOrder ? `On orders above ₹${c.minOrder}` : 'On any order');
    if (c.firstOrderOnly) parts.push('first order only');
    return parts.join(' · ');
};

/** What customers see in the "Offers" list. */
const publicCouponView = (c) => ({
    code: c.code,
    title: c.title || autoTitle(c),
    description: c.description || autoDescription(c),
    type: c.type,
    value: c.value,
    maxDiscount: c.maxDiscount || 0,
    minOrder: c.minOrder || 0,
    firstOrderOnly: Boolean(c.firstOrderOnly),
    endsAt: c.endsAt || null
});

const isLiveNow = (c, now = new Date()) =>
    c.isActive !== false && (!c.startsAt || c.startsAt <= now) && (!c.endsAt || c.endsAt >= now);

/** Discount in ₹ for a coupon on a given item total (before tax / delivery). */
const discountFor = (c, subtotal) => {
    if (c.type === 'flat') return round2(Math.min(c.value || 0, subtotal));
    if (c.type === 'percent') {
        const raw = subtotal * Math.min(100, c.value || 0) / 100;
        return round2(c.maxDiscount ? Math.min(raw, c.maxDiscount) : raw);
    }
    return 0; // free_delivery waives the delivery fee instead
};

/**
 * Validates a coupon for this customer and cart.
 * Returns { coupon, discount, freeDelivery } or { error }.
 */
const evaluateCoupon = async ({ code, subtotal, user }) => {
    const clean = String(code || '').trim().toUpperCase().slice(0, 20);
    if (!clean) return { error: 'Enter a coupon code' };
    const coupon = await CouponModel.findOne({ code: clean }).lean();
    if (!coupon || !isLiveNow(coupon)) return { error: `“${clean}” is not a valid coupon` };

    if (coupon.minOrder && subtotal < coupon.minOrder) {
        return { error: `Add items worth ₹${Math.ceil(coupon.minOrder - subtotal)} more to use ${clean}` };
    }

    if (user?._id) {
        const checks = [];
        if (coupon.firstOrderOnly) checks.push(OrderModel.countDocuments({ userId: user._id, status: COUNTED }));
        else checks.push(Promise.resolve(0));
        if (coupon.perUserLimit) checks.push(OrderModel.countDocuments({ userId: user._id, couponCode: clean, status: COUNTED }));
        else checks.push(Promise.resolve(0));
        const [pastOrders, usedByUser] = await Promise.all(checks);
        if (coupon.firstOrderOnly && pastOrders > 0) return { error: `${clean} is valid on your first order only` };
        if (coupon.perUserLimit && usedByUser >= coupon.perUserLimit) return { error: `You have already used ${clean}` };
    }
    if (coupon.usageLimit) {
        const used = await OrderModel.countDocuments({ couponCode: clean, status: COUNTED });
        if (used >= coupon.usageLimit) return { error: `${clean} has been fully redeemed` };
    }

    return { coupon, discount: discountFor(coupon, subtotal), freeDelivery: coupon.type === 'free_delivery' };
};

/** Live public coupons for the checkout / home "Offers" list. */
const listPublicCoupons = async () => {
    const now = new Date();
    const coupons = await CouponModel.find({ isActive: true, isPublic: true }).sort({ minOrder: 1, createdAt: -1 }).lean();
    return coupons.filter((c) => isLiveNow(c, now)).map(publicCouponView);
};

module.exports = { evaluateCoupon, listPublicCoupons, publicCouponView, autoTitle, autoDescription, discountFor };
