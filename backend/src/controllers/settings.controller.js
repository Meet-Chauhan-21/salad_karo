const SettingsModel = require("../models/settings.model");
const { str, toNumberOrNull, isValidEmail } = require("../utils/validate.utils");
const { cleanImage, cleanLink } = require("../utils/url.utils");
const { storeStatus } = require("../utils/hours.utils");

/* ================================================================== */
/*  STORE SETTINGS                                                     */
/* ================================================================== */

const SECTION_KEYS = ['offers', 'categories', 'bestsellers', 'plans', 'allSalads', 'whyUs'];
const SOCIAL_KEYS = ['instagram', 'facebook', 'youtube', 'twitter', 'linkedin'];
// Footer contact details — only the owner (Super Admin) may change these
const CONTACT_KEYS = ['storeDescription', 'supportEmail', 'supportPhone', 'whatsappNumber', 'storeAddress'];

const storefrontView = (s) => ({
    announcement: {
        enabled: Boolean(s.announcement?.enabled),
        text: s.announcement?.text || '',
        link: s.announcement?.link || ''
    },
    heroTitle: s.heroTitle || '',
    heroSubtitle: s.heroSubtitle || '',
    heroImage: s.heroImage || '',
    splashEnabled: s.splashEnabled !== false,
    splashTagline: s.splashTagline || '',
    homeSections: Object.fromEntries(SECTION_KEYS.map((k) => [k, s.homeSections?.[k] !== false])),
    categoryImages: (s.categoryImages || []).filter((c) => c?.name && c?.image).map((c) => ({ name: c.name, image: c.image })),
    socialLinks: Object.fromEntries(SOCIAL_KEYS.map((k) => [k, s.socialLinks?.[k] || '']))
});

/** Raw values exactly as the owner saved them. */
const baseView = (s) => ({
    storeName: s.storeName,
    storeDescription: s.storeDescription,
    supportEmail: s.supportEmail,
    supportPhone: s.supportPhone,
    whatsappNumber: s.whatsappNumber,
    storeAddress: s.storeAddress,
    isStoreOpen: s.isStoreOpen,
    closedMessage: s.closedMessage,
    openingTime: s.openingTime,
    closingTime: s.closingTime,
    enforceHours: Boolean(s.enforceHours),
    taxRate: s.taxRate,
    deliveryFee: s.deliveryFee,
    freeDeliveryThreshold: s.freeDeliveryThreshold,
    minimumOrderValue: s.minimumOrderValue,
    codEnabled: s.codEnabled,
    onlinePaymentEnabled: s.onlinePaymentEnabled,
    storeLat: s.storeLat,
    storeLng: s.storeLng,
    deliveryRadiusKm: s.deliveryRadiusKm,
    estimatedDeliveryMins: s.estimatedDeliveryMins,
    deliveryOtpEnabled: s.deliveryOtpEnabled !== false,
    ...storefrontView(s)
});

/**
 * What customers see. `isStoreOpen` already includes the opening-hours check, so every
 * storefront screen that reads it (Add buttons, checkout) follows the hours automatically.
 */
const publicSettingsView = (s) => {
    const status = storeStatus(s);
    return {
        ...baseView(s),
        isStoreOpen: status.isOpenNow,
        closedMessage: status.isOpenNow ? s.closedMessage : status.message,
        closedReason: status.reason
    };
};

const adminView = (s) => ({
    ...baseView(s),
    // Rider pay is internal — only the panel sees it
    riderBasePay: s.riderBasePay ?? 25,
    riderPerKmPay: s.riderPerKmPay ?? 5,
    riderRadiusKm: s.riderRadiusKm ?? 8,
    isOpenNow: storeStatus(s).isOpenNow,
    updatedAt: s.updatedAt
});

const getPublicSettings = async (req, res) => {
    try {
        const s = await SettingsModel.getSettings();
        res.set('Cache-Control', 'public, max-age=30');
        res.status(200).json({ success: true, settings: publicSettingsView(s) });
    } catch (err) {
        console.error("Get settings error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

const getAdminSettings = async (req, res) => {
    try {
        const s = await SettingsModel.getSettings();
        res.status(200).json({ success: true, settings: adminView(s) });
    } catch (err) {
        console.error("Get settings error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

/**
 * Home page content (announcement bar, hero text, sections, category photos, social links).
 * Mutates the settings document; returns an error message or null.
 */
const applyStorefront = (s, b) => {
    if (b.announcement !== undefined) {
        const a = b.announcement || {};
        const link = str(a.link, 300);
        if (link && !cleanLink(link)) return "Announcement link must start with / or https://";
        s.announcement = { enabled: Boolean(a.enabled), text: str(a.text, 160), link: cleanLink(link) };
        if (s.announcement.enabled && !s.announcement.text) return "Write the announcement text or switch it off";
    }
    if (b.heroTitle !== undefined) s.heroTitle = str(b.heroTitle, 120);
    if (b.splashEnabled !== undefined) s.splashEnabled = Boolean(b.splashEnabled);
    if (b.splashTagline !== undefined) s.splashTagline = str(b.splashTagline, 80);
    if (b.heroSubtitle !== undefined) s.heroSubtitle = str(b.heroSubtitle, 200);
    if (b.heroImage !== undefined) {
        const img = str(b.heroImage, 500);
        if (img && !cleanImage(img)) return "Hero image must be an https:// link (upload it from the panel)";
        s.heroImage = cleanImage(img);
    }
    if (b.homeSections !== undefined && b.homeSections && typeof b.homeSections === 'object') {
        s.homeSections = Object.fromEntries(SECTION_KEYS.map((k) => [k, b.homeSections[k] !== false]));
    }
    if (b.categoryImages !== undefined) {
        const list = Array.isArray(b.categoryImages) ? b.categoryImages : [];
        const seen = new Set();
        s.categoryImages = list
            .map((c) => ({ name: str(c?.name, 40), image: cleanImage(c?.image) }))
            .filter((c) => c.name && c.image && !seen.has(c.name.toLowerCase()) && seen.add(c.name.toLowerCase()))
            .slice(0, 40);
    }
    if (b.socialLinks !== undefined) {
        const l = b.socialLinks || {};
        const out = {};
        for (const k of SOCIAL_KEYS) {
            const v = str(l[k], 300);
            const name = k === 'twitter' ? 'X (Twitter)' : k[0].toUpperCase() + k.slice(1);
            if (v && !/^https:\/\/[^\s"'<>]+$/i.test(v)) return `${name} link must start with https://`;
            out[k] = v;
        }
        s.socialLinks = out;
    }
    return null;
};

/** Footer contact details (tagline, email, phone, WhatsApp, address). Returns an error message or null. */
const applyContact = (s, b) => {
    const strFields = { storeDescription: 300, storeAddress: 300 };
    for (const [k, max] of Object.entries(strFields)) {
        if (b[k] !== undefined) s[k] = str(b[k], max);
    }
    if (b.supportEmail !== undefined) {
        const email = str(b.supportEmail, 120).toLowerCase();
        if (email && !isValidEmail(email)) return "Enter a valid support email";
        s.supportEmail = email;
    }
    if (b.supportPhone !== undefined) {
        const phone = str(b.supportPhone, 20);
        if (phone && !/^\+?[\d\s-]{8,16}$/.test(phone)) return "Enter a valid support phone number";
        s.supportPhone = phone;
    }
    if (b.whatsappNumber !== undefined) {
        const wa = str(b.whatsappNumber, 20).replace(/\D/g, '');
        if (wa && (wa.length < 10 || wa.length > 15)) return "WhatsApp number needs the country code, e.g. 919876543210";
        s.whatsappNumber = wa;
    }
    return null;
};

/** Store managers and the owner can edit the home page. */
const updateStorefront = async (req, res) => {
    try {
        const s = await SettingsModel.getSettings();
        const b = req.body || {};
        const touchesFooter = b.socialLinks !== undefined || CONTACT_KEYS.some((k) => b[k] !== undefined);
        if (touchesFooter && req.user.role !== 'super_admin') {
            return res.status(403).json({ message: "Only the owner (Super Admin) can change footer contact details and social links", success: false });
        }
        const error = applyStorefront(s, b) || applyContact(s, b);
        if (error) return res.status(400).json({ message: error, success: false });
        await s.save();
        res.status(200).json({ success: true, message: "Home page updated", settings: adminView(s) });
    } catch (err) {
        console.error("Update storefront error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

const updateSettings = async (req, res) => {
    try {
        const s = await SettingsModel.getSettings();
        const b = req.body || {};
        const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

        const strFields = { storeName: 80, closedMessage: 200 };
        for (const [k, max] of Object.entries(strFields)) {
            if (b[k] !== undefined) s[k] = str(b[k], max);
        }
        const contactError = applyContact(s, b);
        if (contactError) return res.status(400).json({ message: contactError, success: false });
        if (b.openingTime !== undefined) { if (!TIME_RE.test(b.openingTime)) return res.status(400).json({ message: "Invalid opening time", success: false }); s.openingTime = b.openingTime; }
        if (b.closingTime !== undefined) { if (!TIME_RE.test(b.closingTime)) return res.status(400).json({ message: "Invalid closing time", success: false }); s.closingTime = b.closingTime; }

        const boolFields = ['isStoreOpen', 'codEnabled', 'onlinePaymentEnabled', 'enforceHours', 'deliveryOtpEnabled'];
        boolFields.forEach(k => { if (b[k] !== undefined) s[k] = Boolean(b[k]); });

        const numFields = {
            taxRate: [0, 50], deliveryFee: [0, 1000], freeDeliveryThreshold: [0, 100000],
            minimumOrderValue: [0, 100000], deliveryRadiusKm: [0, 200], estimatedDeliveryMins: [5, 600],
            riderBasePay: [0, 1000], riderPerKmPay: [0, 200], riderRadiusKm: [0, 100]
        };
        for (const [k, [min, max]] of Object.entries(numFields)) {
            if (b[k] !== undefined) {
                const n = toNumberOrNull(b[k]);
                if (n === null || n < min || n > max) return res.status(400).json({ message: `${k} must be between ${min} and ${max}`, success: false });
                s[k] = n;
            }
        }
        if (b.storeLat !== undefined) s.storeLat = toNumberOrNull(b.storeLat);
        if (b.storeLng !== undefined) s.storeLng = toNumberOrNull(b.storeLng);

        if (!s.codEnabled && !s.onlinePaymentEnabled) {
            return res.status(400).json({ message: "Enable at least one payment method", success: false });
        }

        const error = applyStorefront(s, b);
        if (error) return res.status(400).json({ message: error, success: false });

        await s.save();
        res.status(200).json({ success: true, message: "Settings saved", settings: adminView(s) });
    } catch (err) {
        console.error("Update settings error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

module.exports = {
    getPublicSettings,
    getAdminSettings,
    updateSettings,
    updateStorefront
};
