const SaladModel = require("../models/salad.model");
const { uploadToCloudinary, isCloudinaryConfigured, getSaladCloudinaryFolder } = require("../config/cloudinary.config");
const { str, toNumberOrNull, isObjectId } = require("../utils/validate.utils");
const { isSafeImageUrl } = require("../utils/url.utils");

const ALLOWED_IMAGE_MIME = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"];

const normalizeSalad = (salad) => {
    const obj = salad.toObject ? salad.toObject() : { ...salad };
    if (!Array.isArray(obj.images) || obj.images.length === 0) {
        obj.images = obj.image ? [obj.image] : [];
    }
    return obj;
};

/** Whitelists and validates salad fields coming from the admin panel. */
const parseSaladInput = (body = {}, { partial = false } = {}) => {
    const out = {};

    if (body.name !== undefined || !partial) {
        const v = str(body.name, 100);
        if (!v) return { error: "Name is required" };
        out.name = v;
    }
    if (body.description !== undefined || !partial) {
        const v = str(body.description, 2000);
        if (!v) return { error: "Description is required" };
        out.description = v;
    }
    if (body.price !== undefined || !partial) {
        const v = toNumberOrNull(body.price);
        if (v === null || v <= 0 || v > 100000) return { error: "Enter a valid price" };
        out.price = v;
    }
    if (body.originalPrice !== undefined) {
        const v = toNumberOrNull(body.originalPrice);
        out.originalPrice = v !== null && v > 0 ? v : undefined;
    }
    if (body.rating !== undefined) {
        const v = toNumberOrNull(body.rating);
        if (v !== null) out.rating = Math.min(5, Math.max(0, v));
    }
    if (body.reviews !== undefined) {
        const v = toNumberOrNull(body.reviews);
        if (v !== null) out.reviews = Math.max(0, Math.floor(v));
    }
    if (body.badge !== undefined) out.badge = str(body.badge, 40);
    if (body.category !== undefined) out.category = str(body.category, 40) || "Classic";
    if (body.isActive !== undefined) out.isActive = Boolean(body.isActive);

    // Optional nutrition / details
    for (const k of ["calories", "protein", "carbs", "fat", "fiber", "prepTimeMins"]) {
        if (body[k] !== undefined) {
            const v = toNumberOrNull(body[k]);
            out[k] = v !== null && v >= 0 && v <= 10000 ? v : null;
        }
    }
    if (body.servingSize !== undefined) out.servingSize = str(body.servingSize, 60);
    if (body.ingredients !== undefined) {
        const list = Array.isArray(body.ingredients) ? body.ingredients : String(body.ingredients || "").split(",");
        out.ingredients = list.map(i => str(String(i), 60)).filter(Boolean).slice(0, 30);
    }

    let images = Array.isArray(body.images) ? body.images.filter(isSafeImageUrl).slice(0, 10) : undefined;
    let image = body.image !== undefined ? (isSafeImageUrl(body.image) ? body.image : "") : undefined;

    if (images && images.length > 0 && !image) image = images[0];
    if (image && (!images || images.length === 0)) images = [image];
    if (image && images && !images.includes(image)) images = [image, ...images].slice(0, 10);

    if (image !== undefined) out.image = image;
    if (images !== undefined) out.images = images;

    if (!partial && !out.image) return { error: "At least one image is required" };
    if (partial && body.image !== undefined && !out.image) {
        return { error: "At least one valid image is required" };
    }
    return { value: out };
};

/** Public menu: only active salads. */
const getAllSalads = async (req, res) => {
    try {
        const salads = await SaladModel.find({ isActive: { $ne: false } }).sort({ createdAt: -1 }).lean();
        res.set("Cache-Control", "public, max-age=30");
        res.status(200).json({ success: true, message: "Salads fetched successfully", salads: salads.map(normalizeSalad) });
    } catch (err) {
        console.error("Fetch salads error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Admin: every salad including hidden ones. */
const getAllSaladsAdmin = async (req, res) => {
    try {
        const salads = await SaladModel.find().sort({ createdAt: -1 }).lean();
        res.status(200).json({ success: true, message: "Salads fetched successfully", salads: salads.map(normalizeSalad) });
    } catch (err) {
        console.error("Fetch salads error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const getSaladById = async (req, res) => {
    try {
        const { saladId } = req.params;
        if (!isObjectId(saladId)) return res.status(404).json({ success: false, message: "Salad not found" });
        const salad = await SaladModel.findOne({ _id: saladId, isActive: { $ne: false } }).lean();
        if (!salad) return res.status(404).json({ success: false, message: "Salad not found" });
        res.status(200).json({ success: true, salad: normalizeSalad(salad) });
    } catch (err) {
        console.error("Get salad error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const createSalad = async (req, res) => {
    try {
        const parsed = parseSaladInput(req.body);
        if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });

        const salad = await SaladModel.create({
            rating: 5,
            reviews: 0,
            category: "Classic",
            ...parsed.value,
            isActive: parsed.value.isActive !== undefined ? parsed.value.isActive : true
        });
        res.status(201).json({ success: true, message: "Salad created successfully", salad: normalizeSalad(salad) });
    } catch (err) {
        console.error("Create salad error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const updateSalad = async (req, res) => {
    try {
        const { saladId } = req.params;
        if (!isObjectId(saladId)) return res.status(400).json({ success: false, message: "Invalid salad id" });

        const parsed = parseSaladInput(req.body, { partial: true });
        if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });

        const salad = await SaladModel.findByIdAndUpdate(saladId, { $set: parsed.value }, { new: true, runValidators: true });
        if (!salad) return res.status(404).json({ success: false, message: "Salad not found" });

        res.status(200).json({ success: true, message: "Salad updated successfully", salad: normalizeSalad(salad) });
    } catch (err) {
        console.error("Update salad error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const deleteSalad = async (req, res) => {
    try {
        const { saladId } = req.params;
        if (!isObjectId(saladId)) return res.status(400).json({ success: false, message: "Invalid salad id" });
        const deleted = await SaladModel.findByIdAndDelete(saladId);
        if (!deleted) return res.status(404).json({ success: false, message: "Salad not found" });
        res.status(200).json({ success: true, message: "Salad deleted successfully" });
    } catch (err) {
        console.error("Delete salad error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const toggleSaladStatus = async (req, res) => {
    try {
        const { saladId } = req.params;
        if (!isObjectId(saladId)) return res.status(400).json({ success: false, message: "Invalid salad id" });
        const salad = await SaladModel.findById(saladId);
        if (!salad) return res.status(404).json({ success: false, message: "Salad not found" });

        salad.isActive = !salad.isActive;
        await salad.save();
        res.status(200).json({ success: true, message: "Salad status updated successfully", salad: normalizeSalad(salad) });
    } catch (err) {
        console.error("Toggle salad status error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const uploadSaladImage = async (req, res) => {
    try {
        let imageSource = null;

        if (req.file) {
            if (!ALLOWED_IMAGE_MIME.includes(req.file.mimetype)) {
                return res.status(400).json({ success: false, message: "Only JPG, PNG, WEBP, AVIF or GIF images are allowed" });
            }
            imageSource = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
        } else if (typeof req.body?.imageBase64 === "string" && /^data:image\/(jpeg|png|webp|avif|gif);base64,/i.test(req.body.imageBase64)) {
            imageSource = req.body.imageBase64;
        }

        if (!imageSource) {
            return res.status(400).json({ success: false, message: "Please choose a valid image file" });
        }

        if (!isCloudinaryConfigured()) {
            return res.status(400).json({
                success: false,
                isConfigured: false,
                message: "Cloudinary is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET to the backend .env file."
            });
        }

        const saladName = str(req.body?.saladName, 100) || "general";
        const folder = getSaladCloudinaryFolder(saladName);
        const filePrefix = saladName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "salad";

        const uploadResult = await uploadToCloudinary(imageSource, {
            folder,
            public_id: `${filePrefix}_${Date.now()}`,
            resource_type: "image"
        });

        res.status(200).json({ success: true, message: "Image uploaded successfully", url: uploadResult.url, public_id: uploadResult.public_id, folder });
    } catch (error) {
        console.error("Upload salad image error:", error);
        res.status(500).json({ success: false, message: "Failed to upload image" });
    }
};

module.exports = {
    getAllSalads,
    getAllSaladsAdmin,
    getSaladById,
    createSalad,
    updateSalad,
    deleteSalad,
    toggleSaladStatus,
    uploadSaladImage
};
