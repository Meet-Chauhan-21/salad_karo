const multer = require("multer");
const router = require("express").Router();
const {
    getAllSalads,
    getAllSaladsAdmin,
    getSaladById,
    createSalad,
    updateSalad,
    deleteSalad,
    toggleSaladStatus,
    uploadSaladImage
} = require("../controllers/salad.controller");
const { ensureAdmin } = require("../middlewares/auth.middleware");

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (/^image\/(jpeg|png|webp|avif|gif)$/.test(file.mimetype)) return cb(null, true);
        cb(new Error("Only image files are allowed"));
    }
});

// Public
router.get("/all", getAllSalads);

// Admin
router.get("/admin/all", ensureAdmin, getAllSaladsAdmin);
router.post("/create", ensureAdmin, createSalad);
router.put("/update/:saladId", ensureAdmin, updateSalad);
router.delete("/delete/:saladId", ensureAdmin, deleteSalad);
router.put("/toggle-status/:saladId", ensureAdmin, toggleSaladStatus);
router.post("/upload-image", ensureAdmin, (req, res, next) => {
    upload.single("imageFile")(req, res, (err) => {
        if (err) return res.status(400).json({ success: false, message: err.code === "LIMIT_FILE_SIZE" ? "Image must be smaller than 8 MB" : err.message });
        next();
    });
}, uploadSaladImage);

// Public single salad (keep last)
router.get("/:saladId", getSaladById);

module.exports = router;
