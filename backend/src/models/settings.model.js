const mongoose = require("mongoose");
const Schema = mongoose.Schema;

/**
 * Single-document store configuration, editable by the Super Admin.
 * Pricing values here are the source of truth for order totals on the server.
 */
const SettingsSchema = new Schema({
    key: { type: String, default: 'global', unique: true },

    storeName: { type: String, default: 'Salad Karo', trim: true, maxlength: 80 },
    storeDescription: { type: String, default: 'Fresh, healthy, and delicious salads delivered to your doorstep', maxlength: 300 },
    supportEmail: { type: String, default: '', trim: true, maxlength: 120 },
    supportPhone: { type: String, default: '', trim: true, maxlength: 20 },
    whatsappNumber: { type: String, default: '919265379915', trim: true, maxlength: 20 },
    storeAddress: { type: String, default: '', maxlength: 300 },

    isStoreOpen: { type: Boolean, default: true },
    closedMessage: { type: String, default: 'We are currently closed. Please order during delivery hours.', maxlength: 200 },
    openingTime: { type: String, default: '07:00' },
    closingTime: { type: String, default: '22:00' },

    taxRate: { type: Number, default: 5, min: 0, max: 50 },                // percent
    deliveryFee: { type: Number, default: 50, min: 0, max: 1000 },          // INR
    freeDeliveryThreshold: { type: Number, default: 500, min: 0, max: 100000 },
    minimumOrderValue: { type: Number, default: 0, min: 0, max: 100000 },

    codEnabled: { type: Boolean, default: true },
    onlinePaymentEnabled: { type: Boolean, default: true },

    // Delivery radius check (0 = disabled). Store coordinates used as centre point.
    storeLat: { type: Number, default: null },
    storeLng: { type: Number, default: null },
    deliveryRadiusKm: { type: Number, default: 0, min: 0, max: 200 },
    estimatedDeliveryMins: { type: Number, default: 35, min: 5, max: 600 },

    // Close the store automatically outside openingTime – closingTime (India time)
    enforceHours: { type: Boolean, default: false },

    /* ---------- Delivery partners (riders) ---------- */
    riderBasePay: { type: Number, default: 25, min: 0, max: 1000 },      // ₹ per delivered order
    riderPerKmPay: { type: Number, default: 5, min: 0, max: 200 },       // ₹ per km (kitchen → customer)
    riderRadiusKm: { type: Number, default: 8, min: 0, max: 100 },       // riders see requests from kitchens this close (0 = all)
    deliveryOtpEnabled: { type: Boolean, default: true },                // rider must enter the customer's 4-digit code

    /* ---------- App start (splash) ---------- */
    splashEnabled: { type: Boolean, default: true },
    splashTagline: { type: String, default: '', maxlength: 80 },

    /* ---------- Storefront (Admin → Home page) ---------- */
    announcement: {
        type: new Schema({
            enabled: { type: Boolean, default: false },
            text: { type: String, default: '', maxlength: 160 },
            link: { type: String, default: '', maxlength: 300 }
        }, { _id: false }),
        default: () => ({})
    },
    heroTitle: { type: String, default: '', maxlength: 120 },
    heroSubtitle: { type: String, default: '', maxlength: 200 },
    heroImage: { type: String, default: '', maxlength: 500 },
    homeSections: {
        type: new Schema({
            offers: { type: Boolean, default: true },
            categories: { type: Boolean, default: true },
            bestsellers: { type: Boolean, default: true },
            plans: { type: Boolean, default: true },
            allSalads: { type: Boolean, default: true },
            whyUs: { type: Boolean, default: true }
        }, { _id: false }),
        default: () => ({})
    },
    // Optional photo per menu category for the "What's on your mind?" row
    categoryImages: {
        type: [new Schema({ name: { type: String, maxlength: 40 }, image: { type: String, maxlength: 500 } }, { _id: false })],
        default: []
    },
    socialLinks: {
        type: new Schema({
            instagram: { type: String, default: '', maxlength: 300 },
            facebook: { type: String, default: '', maxlength: 300 },
            youtube: { type: String, default: '', maxlength: 300 },
            twitter: { type: String, default: '', maxlength: 300 },
            linkedin: { type: String, default: '', maxlength: 300 }
        }, { _id: false }),
        default: () => ({})
    }
}, { timestamps: true });

SettingsSchema.statics.getSettings = async function () {
    let settings = await this.findOne({ key: 'global' });
    if (!settings) {
        settings = await this.create({ key: 'global' });
    }
    return settings;
};

const SettingsModel = mongoose.model("settings", SettingsSchema);
module.exports = SettingsModel;
