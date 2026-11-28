const mongoose = require("mongoose");
const Schema = mongoose.Schema;

/**
 * Home page banner managed from Admin → Home page.
 *
 * Two kinds:
 *   image    – uploaded picture or GIF on Cloudinary (JPG / PNG / WEBP / GIF)
 *   animated – designed in code like the Zomato / Swiggy app banners: gradient theme, floating
 *              food stickers, sliding headline and a shimmering button. Crisp on every screen,
 *              loads instantly (no heavy GIF) and the text is editable from the panel.
 *
 * Placements:
 *   hero  – big slider at the top of the home page
 *   offer – "Offers for you" cards row
 *   strip – full-width banner between home page sections
 *   popup – full-screen promo shown once per visit when the app opens
 */
const PLACEMENTS = ['hero', 'offer', 'strip', 'popup'];
const KINDS = ['image', 'animated'];
const THEMES = ['fresh', 'sunrise', 'berry', 'ocean', 'midnight', 'mango', 'festive', 'mint'];
const ANIMATIONS = ['float', 'bounce', 'orbit', 'confetti', 'rain'];

const BannerSchema = new Schema({
    kind: { type: String, enum: KINDS, default: 'image' },
    title: { type: String, trim: true, maxlength: 80, default: '' },
    subtitle: { type: String, trim: true, maxlength: 160, default: '' },
    image: { type: String, maxlength: 500, default: '' },         // required for kind "image"
    mobileImage: { type: String, maxlength: 500, default: '' },   // optional tall/square version for phones
    link: { type: String, maxlength: 300, default: '' },          // "/menu?category=Diet" or https://…
    ctaLabel: { type: String, trim: true, maxlength: 30, default: '' },
    showText: { type: Boolean, default: false },                  // draw title/subtitle over the image

    // ---- animated banners ----
    theme: { type: String, enum: THEMES, default: 'fresh' },
    animation: { type: String, enum: ANIMATIONS, default: 'float' },
    stickers: { type: [String], default: [] },                    // up to 4 emoji, e.g. ["🥗","🥑"]
    badge: { type: String, trim: true, maxlength: 24, default: '' },     // small pill, e.g. "NEW" / "LIMITED"
    eyebrow: { type: String, trim: true, maxlength: 40, default: '' },   // line above the title
    couponCode: { type: String, trim: true, uppercase: true, maxlength: 20, default: '' }, // tap = apply at checkout

    placement: { type: String, enum: PLACEMENTS, default: 'hero', index: true },
    sortOrder: { type: Number, default: 0 },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    // Marks the ready-made banners added from the panel, so they are only added once
    starterKey: { type: String, default: '' }
}, { timestamps: true });

BannerSchema.index({ placement: 1, sortOrder: 1 });

const BannerModel = mongoose.model("banners", BannerSchema);
BannerModel.PLACEMENTS = PLACEMENTS;
BannerModel.KINDS = KINDS;
BannerModel.THEMES = THEMES;
BannerModel.ANIMATIONS = ANIMATIONS;
module.exports = BannerModel;
