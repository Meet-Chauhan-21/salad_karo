const multer = require("multer");
const router = require("express").Router();
const { getUploadSignature, uploadImage } = require("../controllers/upload.controller");
const { ensureAdmin } = require("../middlewares/auth.middleware");
const { rateLimit } = require("../middlewares/security.middleware");

const uploadLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 120, message: "Too many uploads. Please wait a few minutes." });

// Vercel functions accept ~4.5 MB bodies, so bigger files use the signed direct upload instead.
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 4 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (/^image\/(jpeg|png|webp|avif|gif)$/.test(file.mimetype)) return cb(null, true);
        cb(new Error("Only JPG, PNG, WEBP, AVIF or GIF images are allowed"));
    }
});

router.post("/sign", ensureAdmin, uploadLimiter, getUploadSignature);
router.post("/image", ensureAdmin, uploadLimiter, (req, res, next) => {
    upload.single("imageFile")(req, res, (err) => {
        if (err) return res.status(400).json({ success: false, message: err.code === "LIMIT_FILE_SIZE" ? "Image must be smaller than 4 MB" : err.message });
        next();
    });
}, uploadImage);

module.exports = router;
