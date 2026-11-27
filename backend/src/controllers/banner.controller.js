const BannerModel = require("../models/banner.model");
const { str, isObjectId, toNumberOrNull } = require("../utils/validate.utils");
const { cleanImage, cleanLink } = require("../utils/url.utils");
const { deleteCloudinaryAsset } = require("../config/cloudinary.config");

const toDateOrNull = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d;
};

const publicView = (b) => ({
    _id: b._id,
    title: b.title || '',
    subtitle: b.subtitle || '',
    image: b.image,
    mobileImage: b.mobileImage || '',
    link: b.link || '',
    ctaLabel: b.ctaLabel || '',
    showText: Boolean(b.showText),
    placement: b.placement
});

/** Reads + validates banner fields. Returns { data } or { error }. */
const readBannerBody = (b = {}, { partial = false } = {}) => {
    const data = {};
    if (!partial || b.image !== undefined) {
        const image = cleanImage(b.image);
        if (!image) return { error: "Upload a banner image (or GIF) first" };
        data.image = image;
    }
    if (b.mobileImage !== undefined) {
        const m = str(b.mobileImage, 500);
        if (m && !cleanImage(m)) return { error: "Phone image must be an https:// link" };
        data.mobileImage = cleanImage(m);
    }
    if (b.link !== undefined) {
        const link = str(b.link, 300);
        if (link && !cleanLink(link)) return { error: "Link must be a page like /menu or an https:// address" };
        data.link = cleanLink(link);
    }
    if (b.title !== undefined) data.title = str(b.title, 80);
    if (b.subtitle !== undefined) data.subtitle = str(b.subtitle, 160);
    if (b.ctaLabel !== undefined) data.ctaLabel = str(b.ctaLabel, 30);
    if (b.showText !== undefined) data.showText = Boolean(b.showText);
    if (b.isActive !== undefined) data.isActive = Boolean(b.isActive);
    if (!partial || b.placement !== undefined) {
        if (!BannerModel.PLACEMENTS.includes(b.placement)) return { error: "Choose where the banner appears" };
        data.placement = b.placement;
    }
    if (b.sortOrder !== undefined) data.sortOrder = Math.max(0, Math.floor(toNumberOrNull(b.sortOrder) || 0));
    for (const k of ['startsAt', 'endsAt']) {
        if (b[k] !== undefined) {
            const d = toDateOrNull(b[k]);
            if (d === undefined) return { error: "Invalid date" };
            data[k] = d;
        }
    }
    if (data.startsAt && data.endsAt && data.endsAt < data.startsAt) return { error: "End date must be after the start date" };
    return { data };
};

/* ---------------- Public ---------------- */
const getPublicBanners = async (req, res) => {
    try {
        const now = new Date();
        const banners = await BannerModel.find({
            isActive: true,
            $and: [
                { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
                { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] }
            ]
        }).sort({ placement: 1, sortOrder: 1, createdAt: -1 }).lean();
        res.set('Cache-Control', 'public, max-age=60');
        res.status(200).json({ success: true, banners: banners.map(publicView) });
    } catch (err) {
        console.error("Public banners error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ---------------- Admin ---------------- */
const listBanners = async (req, res) => {
    try {
        const banners = await BannerModel.find().sort({ placement: 1, sortOrder: 1, createdAt: -1 }).lean();
        res.status(200).json({ success: true, banners });
    } catch (err) {
        console.error("List banners error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const createBanner = async (req, res) => {
    try {
        const { data, error } = readBannerBody(req.body);
        if (error) return res.status(400).json({ success: false, message: error });
        if (data.sortOrder === undefined) {
            const last = await BannerModel.findOne({ placement: data.placement }).sort({ sortOrder: -1 }).select('sortOrder').lean();
            data.sortOrder = (last?.sortOrder ?? -1) + 1;
        }
        const banner = await BannerModel.create(data);
        res.status(201).json({ success: true, message: "Banner added", banner });
    } catch (err) {
        console.error("Create banner error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const updateBanner = async (req, res) => {
    try {
        const { bannerId } = req.params;
        if (!isObjectId(bannerId)) return res.status(400).json({ success: false, message: "Invalid banner" });
        const { data, error } = readBannerBody(req.body, { partial: true });
        if (error) return res.status(400).json({ success: false, message: error });
        const before = await BannerModel.findById(bannerId).lean();
        if (!before) return res.status(404).json({ success: false, message: "Banner not found" });
        const banner = await BannerModel.findByIdAndUpdate(bannerId, { $set: data }, { new: true, runValidators: true }).lean();
        // Replaced images are removed from Cloudinary so the folder doesn't fill up with unused files
        for (const k of ['image', 'mobileImage']) {
            if (data[k] !== undefined && before[k] && before[k] !== data[k]) deleteCloudinaryAsset(before[k]);
        }
        res.status(200).json({ success: true, message: "Banner saved", banner });
    } catch (err) {
        console.error("Update banner error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const deleteBanner = async (req, res) => {
    try {
        const { bannerId } = req.params;
        if (!isObjectId(bannerId)) return res.status(400).json({ success: false, message: "Invalid banner" });
        const banner = await BannerModel.findByIdAndDelete(bannerId).lean();
        if (!banner) return res.status(404).json({ success: false, message: "Banner not found" });
        deleteCloudinaryAsset(banner.image);
        if (banner.mobileImage) deleteCloudinaryAsset(banner.mobileImage);
        res.status(200).json({ success: true, message: "Banner deleted" });
    } catch (err) {
        console.error("Delete banner error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Saves the order of banners inside one placement: body { ids: [...] } (top first). */
const reorderBanners = async (req, res) => {
    try {
        const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(isObjectId).slice(0, 100) : [];
        if (!ids.length) return res.status(400).json({ success: false, message: "Nothing to reorder" });
        await BannerModel.bulkWrite(ids.map((id, i) => ({ updateOne: { filter: { _id: id }, update: { $set: { sortOrder: i } } } })));
        res.status(200).json({ success: true, message: "Order saved" });
    } catch (err) {
        console.error("Reorder banners error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

module.exports = { getPublicBanners, listBanners, createBanner, updateBanner, deleteBanner, reorderBanners };
