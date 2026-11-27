const { isCloudinaryConfigured, uploadToCloudinary, signUpload, folderFor } = require("../config/cloudinary.config");
const { str } = require("../utils/validate.utils");

const NOT_CONFIGURED = "Image storage (Cloudinary) is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET to the backend environment.";

/** Signed params so the admin panel can upload straight to Cloudinary (no size limit from our API host). */
const getUploadSignature = (req, res) => {
    if (!isCloudinaryConfigured()) return res.status(400).json({ success: false, isConfigured: false, message: NOT_CONFIGURED });
    const folder = folderFor(str(req.body?.kind, 20), str(req.body?.name, 100));
    if (!folder) return res.status(400).json({ success: false, message: "Unknown upload type" });
    res.status(200).json({ success: true, ...signUpload(folder) });
};

/** Fallback: small image sent through the API (multipart "imageFile"). */
const uploadImage = async (req, res) => {
    try {
        if (!isCloudinaryConfigured()) return res.status(400).json({ success: false, isConfigured: false, message: NOT_CONFIGURED });
        if (!req.file) return res.status(400).json({ success: false, message: "Please choose an image" });
        const folder = folderFor(str(req.body?.kind, 20), str(req.body?.name, 100));
        if (!folder) return res.status(400).json({ success: false, message: "Unknown upload type" });

        const source = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
        const result = await uploadToCloudinary(source, { folder, resource_type: "image" });
        res.status(200).json({ success: true, url: result.url, public_id: result.public_id, folder });
    } catch (err) {
        console.error("Upload image error:", err);
        res.status(500).json({ success: false, message: "Upload failed. Please try another image." });
    }
};

module.exports = { getUploadSignature, uploadImage };
