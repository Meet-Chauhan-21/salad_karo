const mongoose = require("mongoose");
const Schema = mongoose.Schema;

/**
 * Home page banner managed from Admin → Home page.
 * Images live on Cloudinary (JPG / PNG / WEBP or animated GIF).
 *
 * Placements:
 *   hero  – big slider at the top of the home page
 *   offer – "Offers for you" cards row
 *   strip – full-width banner / GIF between home page sections
 */
const PLACEMENTS = ['hero', 'offer', 'strip'];

const BannerSchema = new Schema({
    title: { type: String, trim: true, maxlength: 80, default: '' },
    subtitle: { type: String, trim: true, maxlength: 160, default: '' },
    image: { type: String, required: true, maxlength: 500 },
    mobileImage: { type: String, maxlength: 500, default: '' },   // optional tall/square version for phones
    link: { type: String, maxlength: 300, default: '' },          // "/menu?category=Diet" or https://…
    ctaLabel: { type: String, trim: true, maxlength: 30, default: '' },
    showText: { type: Boolean, default: false },                  // draw title/subtitle over the image
    placement: { type: String, enum: PLACEMENTS, default: 'hero', index: true },
    sortOrder: { type: Number, default: 0 },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true }
}, { timestamps: true });

BannerSchema.index({ placement: 1, sortOrder: 1 });

const BannerModel = mongoose.model("banners", BannerSchema);
BannerModel.PLACEMENTS = PLACEMENTS;
module.exports = BannerModel;
