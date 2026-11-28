const BannerModel = require("../models/banner.model");
const SettingsModel = require("../models/settings.model");
const CouponModel = require("../models/coupon.model");

/**
 * Ready-made animated banners (Zomato / Swiggy app style). The text uses the store's live
 * settings (delivery time, free-delivery amount) at the moment they are added; everything
 * stays editable from Admin → Home page & banners.
 */
const buildStarterBanners = ({ mins, freeAbove, welcomeCoupon }) => [
    {
        starterKey: 'hero-fresh',
        placement: 'hero', theme: 'fresh', animation: 'float',
        eyebrow: 'Fresh · Healthy · Fast', badge: 'NEW',
        title: `Fresh salads in ${mins} minutes`,
        subtitle: 'Chopped and tossed only after you order',
        stickers: ['🥗', '🥑', '🥒', '🍅'],
        ctaLabel: 'Order now', link: '/menu'
    },
    {
        starterKey: 'hero-free-delivery',
        placement: 'hero', theme: 'sunrise', animation: 'orbit',
        eyebrow: 'No coupon needed', badge: 'FREE',
        title: freeAbove > 0 ? `Free delivery above ₹${freeAbove}` : 'Free delivery on every order',
        subtitle: 'Fill your bowl, skip the delivery fee',
        stickers: ['🛵', '🥗', '🍋', '✨'],
        ctaLabel: 'Start ordering', link: '/menu'
    },
    {
        starterKey: 'hero-plans',
        placement: 'hero', theme: 'berry', animation: 'bounce',
        eyebrow: 'Salad Karo Plans', badge: 'SAVE MORE',
        title: 'A fresh bowl every day',
        subtitle: 'Weekly & monthly plans for your health goals',
        stickers: ['🍓', '🥝', '🫐', '🥗'],
        ctaLabel: 'View plans', link: '/membership'
    },
    {
        starterKey: 'offer-protein',
        placement: 'offer', theme: 'mango', animation: 'bounce',
        eyebrow: 'Gym days', title: 'Protein power bowls',
        subtitle: 'Paneer, chickpeas, sprouts & more',
        stickers: ['💪', '🥚', '🫘'],
        ctaLabel: 'Explore', link: '/menu'
    },
    {
        starterKey: 'offer-office',
        placement: 'offer', theme: 'ocean', animation: 'float',
        eyebrow: 'Work lunch', title: 'Light, fresh, no food coma',
        subtitle: 'Perfect for your office lunch break',
        stickers: ['💼', '🥗', '🥤'],
        ctaLabel: 'Order lunch', link: '/menu'
    },
    {
        starterKey: 'strip-green',
        placement: 'strip', theme: 'midnight', animation: 'rain',
        eyebrow: '100% vegetarian', title: 'Eat green, feel great',
        subtitle: 'Hand-picked veggies from local farms, every single day',
        stickers: ['🍃', '🥬', '🥦', '🌿'],
        ctaLabel: 'See the menu', link: '/menu'
    },
    {
        starterKey: 'popup-welcome',
        placement: 'popup', theme: 'festive', animation: 'confetti',
        badge: welcomeCoupon ? 'WELCOME OFFER' : 'WELCOME',
        eyebrow: 'Hey there 👋',
        title: welcomeCoupon ? `${welcomeCoupon.headline} on your first order` : 'Your healthy bowl is waiting',
        subtitle: welcomeCoupon ? `Use code ${welcomeCoupon.code} at checkout` : `Fresh salads at your door in ${mins} minutes`,
        couponCode: welcomeCoupon ? welcomeCoupon.code : '',
        stickers: ['🎉', '🥗', '🥑', '✨'],
        ctaLabel: 'Order now', link: '/menu'
    }
];

const couponHeadline = (c) => {
    if (c.type === 'free_delivery') return 'Free delivery';
    if (c.type === 'flat') return `₹${c.value} OFF`;
    return `${c.value}% OFF`;
};

/** Inserts the ready-made banners that are not there yet. Returns how many were added. */
const addStarterBanners = async () => {
    const settings = await SettingsModel.getSettings();
    const now = new Date();
    const coupon = await CouponModel.findOne({
        isActive: true, isPublic: true, firstOrderOnly: true,
        $and: [{ $or: [{ startsAt: null }, { startsAt: { $lte: now } }] }, { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] }]
    }).sort({ createdAt: -1 }).lean();

    const list = buildStarterBanners({
        mins: settings.estimatedDeliveryMins || 35,
        freeAbove: settings.freeDeliveryThreshold || 0,
        welcomeCoupon: coupon ? { code: coupon.code, headline: couponHeadline(coupon) } : null
    });

    const existing = await BannerModel.find({ starterKey: { $in: list.map((b) => b.starterKey) } }).select('starterKey').lean();
    const have = new Set(existing.map((b) => b.starterKey));
    const missing = list.filter((b) => !have.has(b.starterKey));
    if (!missing.length) return 0;

    // Put the new banners after the existing ones of the same placement
    const lastOrder = {};
    for (const b of missing) {
        if (lastOrder[b.placement] === undefined) {
            const last = await BannerModel.findOne({ placement: b.placement }).sort({ sortOrder: -1 }).select('sortOrder').lean();
            lastOrder[b.placement] = last?.sortOrder ?? -1;
        }
        lastOrder[b.placement] += 1;
        b.sortOrder = lastOrder[b.placement];
    }
    await BannerModel.insertMany(missing.map((b) => ({ ...b, kind: 'animated', isActive: true })));
    return missing.length;
};

module.exports = { addStarterBanners, buildStarterBanners };
