const mongoose = require("mongoose");
const Schema = mongoose.Schema;

/**
 * A partner cloud kitchen (usually a home kitchen run by a family).
 * The platform owner (Super Admin) creates kitchens and gives each one a login (role "kitchen").
 * New orders are routed to the nearest kitchen that is active, accepting orders and covers the address.
 */
const KitchenSchema = new Schema({
    name: { type: String, required: true, trim: true, maxlength: 80 },
    code: { type: String, trim: true, uppercase: true, maxlength: 8, default: '' },
    ownerName: { type: String, trim: true, maxlength: 80, default: '' },
    phone: { type: String, trim: true, maxlength: 15, default: '' },

    address: { type: String, trim: true, maxlength: 300, default: '' },
    area: { type: String, trim: true, maxlength: 120, default: '' },
    city: { type: String, trim: true, maxlength: 80, default: '' },
    lat: { type: Number, min: -90, max: 90, default: null },
    lng: { type: Number, min: -180, max: 180, default: null },

    // Orders farther than this are not auto-assigned to the kitchen (0 = no limit).
    serviceRadiusKm: { type: Number, min: 0, max: 100, default: 0 },
    // Platform share of the food subtotal. Kitchen earning = subtotal × (100 − commission) / 100.
    commissionPercent: { type: Number, min: 0, max: 100, default: 0 },

    // Controlled by the owner: a disabled kitchen never receives orders and is hidden from partners' choices.
    isActive: { type: Boolean, default: true },
    // Controlled by the kitchen itself: the "Accepting orders" switch.
    isAccepting: { type: Boolean, default: true },

    notes: { type: String, trim: true, maxlength: 500, default: '' }
}, { timestamps: true });

KitchenSchema.index({ isActive: 1, isAccepting: 1 });

const KitchenModel = mongoose.model("kitchens", KitchenSchema);
module.exports = KitchenModel;
