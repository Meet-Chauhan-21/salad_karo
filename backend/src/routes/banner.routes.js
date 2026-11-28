const router = require("express").Router();
const { getPublicBanners, listBanners, createBanner, updateBanner, deleteBanner, reorderBanners, createStarterBanners } = require("../controllers/banner.controller");
const { ensureAdmin } = require("../middlewares/auth.middleware");

// Public: live home page banners
router.get("/", getPublicBanners);

// Store managers + owner (Admin → Home page)
router.get("/admin/all", ensureAdmin, listBanners);
router.post("/", ensureAdmin, createBanner);
router.put("/reorder", ensureAdmin, reorderBanners);
router.post("/starter", ensureAdmin, createStarterBanners);
router.put("/:bannerId", ensureAdmin, updateBanner);
router.delete("/:bannerId", ensureAdmin, deleteBanner);

module.exports = router;
