const CouponModel = require("../models/coupon.model");
const OrderModel = require("../models/order.model");
const { str, toNumberOrNull, isObjectId } = require("../utils/validate.utils");
const { listPublicCoupons, autoTitle, autoDescription } = require("../services/coupon.service");

const round2 = (n) => Math.round((n || 0) * 100) / 100;

const toDateOrNull = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d;
};

/** Reads + validates coupon fields. Returns { data } or { error }. */
const readCouponBody = (b = {}, { partial = false } = {}) => {
    const data = {};
    if (!partial || b.code !== undefined) {
        const code = str(b.code, 20).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (code.length < 3) return { error: "Coupon code must be at least 3 letters / numbers" };
        data.code = code;
    }
    if (b.title !== undefined) data.title = str(b.title, 60);
    if (b.description !== undefined) data.description = str(b.description, 200);
    if (!partial || b.type !== undefined) {
        const type = ['percent', 'flat', 'free_delivery'].includes(b.type) ? b.type : null;
        if (!type) return { error: "Choose a discount type" };
        data.type = type;
    }
    for (const [k, min, max] of [['value', 0, 100000], ['maxDiscount', 0, 100000], ['minOrder', 0, 100000], ['usageLimit', 0, 1000000], ['perUserLimit', 0, 1000]]) {
        if (b[k] !== undefined) {
            const n = toNumberOrNull(b[k]);
            if (n === null || n < min || n > max) return { error: `${k} must be between ${min} and ${max}` };
            data[k] = ['usageLimit', 'perUserLimit'].includes(k) ? Math.floor(n) : n;
        }
    }
    const type = data.type ?? b.type;
    if (type === 'percent' && data.value !== undefined && (data.value <= 0 || data.value > 100)) return { error: "Percentage must be between 1 and 100" };
    if (type === 'flat' && data.value !== undefined && data.value <= 0) return { error: "Enter the discount amount" };
    for (const k of ['startsAt', 'endsAt']) {
        if (b[k] !== undefined) {
            const d = toDateOrNull(b[k]);
            if (d === undefined) return { error: "Invalid date" };
            data[k] = d;
        }
    }
    if (data.startsAt && data.endsAt && data.endsAt < data.startsAt) return { error: "End date must be after the start date" };
    for (const k of ['firstOrderOnly', 'isPublic', 'isActive']) {
        if (b[k] !== undefined) data[k] = Boolean(b[k]);
    }
    return { data };
};

const usageByCode = async (codes) => {
    if (!codes.length) return new Map();
    const rows = await OrderModel.aggregate([
        { $match: { couponCode: { $in: codes }, status: { $nin: ['Cancelled', 'Pending Payment'] } } },
        { $group: { _id: '$couponCode', uses: { $sum: 1 }, discount: { $sum: '$discount' }, sales: { $sum: '$total' } } }
    ]);
    return new Map(rows.map((r) => [r._id, r]));
};

const adminView = (c, usage) => ({
    ...c,
    displayTitle: c.title || autoTitle(c),
    displayDescription: c.description || autoDescription(c),
    uses: usage?.uses || 0,
    totalDiscount: round2(usage?.discount),
    sales: round2(usage?.sales)
});

/* ---------------- Public ---------------- */
const getPublicCoupons = async (req, res) => {
    try {
        res.set('Cache-Control', 'public, max-age=60');
        res.status(200).json({ success: true, coupons: await listPublicCoupons() });
    } catch (err) {
        console.error("Public coupons error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ---------------- Admin ---------------- */
const listCoupons = async (req, res) => {
    try {
        const coupons = await CouponModel.find().sort({ isActive: -1, createdAt: -1 }).lean();
        const usage = await usageByCode(coupons.map((c) => c.code));
        res.status(200).json({ success: true, coupons: coupons.map((c) => adminView(c, usage.get(c.code))) });
    } catch (err) {
        console.error("List coupons error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const createCoupon = async (req, res) => {
    try {
        const { data, error } = readCouponBody(req.body);
        if (error) return res.status(400).json({ success: false, message: error });
        if (await CouponModel.exists({ code: data.code })) return res.status(409).json({ success: false, message: `${data.code} already exists` });
        const coupon = await CouponModel.create(data);
        res.status(201).json({ success: true, message: `Coupon ${coupon.code} created`, coupon: adminView(coupon.toObject()) });
    } catch (err) {
        console.error("Create coupon error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const updateCoupon = async (req, res) => {
    try {
        const { couponId } = req.params;
        if (!isObjectId(couponId)) return res.status(400).json({ success: false, message: "Invalid coupon" });
        const { data, error } = readCouponBody(req.body, { partial: true });
        if (error) return res.status(400).json({ success: false, message: error });
        if (data.code && await CouponModel.exists({ code: data.code, _id: { $ne: couponId } })) {
            return res.status(409).json({ success: false, message: `${data.code} already exists` });
        }
        const coupon = await CouponModel.findByIdAndUpdate(couponId, { $set: data }, { new: true, runValidators: true }).lean();
        if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found" });
        const usage = await usageByCode([coupon.code]);
        res.status(200).json({ success: true, message: "Coupon saved", coupon: adminView(coupon, usage.get(coupon.code)) });
    } catch (err) {
        console.error("Update coupon error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const deleteCoupon = async (req, res) => {
    try {
        const { couponId } = req.params;
        if (!isObjectId(couponId)) return res.status(400).json({ success: false, message: "Invalid coupon" });
        const coupon = await CouponModel.findByIdAndDelete(couponId);
        if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found" });
        res.status(200).json({ success: true, message: `Coupon ${coupon.code} deleted` });
    } catch (err) {
        console.error("Delete coupon error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

module.exports = { getPublicCoupons, listCoupons, createCoupon, updateCoupon, deleteCoupon };
