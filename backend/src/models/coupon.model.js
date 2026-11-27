const mongoose = require("mongoose");
const Schema = mongoose.Schema;

/**
 * Discount coupon (Zomato / Swiggy style "Offers").
 * Usage is counted from orders (couponCode), so cancelled orders automatically free up a use.
 */
const CouponSchema = new Schema({
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 20, unique: true },
    title: { type: String, trim: true, maxlength: 60, default: '' },          // "50% OFF up to ₹100"
    description: { type: String, trim: true, maxlength: 200, default: '' },   // "On orders above ₹299"

    type: { type: String, enum: ['percent', 'flat', 'free_delivery'], default: 'percent' },
    value: { type: Number, min: 0, max: 100000, default: 0 },                 // % or ₹ (ignored for free_delivery)
    maxDiscount: { type: Number, min: 0, max: 100000, default: 0 },           // cap for percent coupons (0 = no cap)
    minOrder: { type: Number, min: 0, max: 100000, default: 0 },              // item total needed

    firstOrderOnly: { type: Boolean, default: false },
    usageLimit: { type: Number, min: 0, default: 0 },                         // total uses (0 = unlimited)
    perUserLimit: { type: Number, min: 0, default: 1 },                       // uses per customer (0 = unlimited)

    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    isPublic: { type: Boolean, default: true },                               // listed on checkout / home "Offers"
    isActive: { type: Boolean, default: true }
}, { timestamps: true });

CouponSchema.index({ isActive: 1, isPublic: 1 });

const CouponModel = mongoose.model("coupons", CouponSchema);
module.exports = CouponModel;
