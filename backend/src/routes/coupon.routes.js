const router = require("express").Router();
const { getPublicCoupons, listCoupons, createCoupon, updateCoupon, deleteCoupon } = require("../controllers/coupon.controller");
const { ensureAdmin } = require("../middlewares/auth.middleware");

// Public: live offers shown on the home page and at checkout
router.get("/", getPublicCoupons);

// Store managers + owner
router.get("/admin/all", ensureAdmin, listCoupons);
router.post("/", ensureAdmin, createCoupon);
router.put("/:couponId", ensureAdmin, updateCoupon);
router.delete("/:couponId", ensureAdmin, deleteCoupon);

module.exports = router;
