const router = require("express").Router();

router.use("/auth", require("./auth.routes"));
router.use("/orders", require("./order.routes"));
router.use("/salads", require("./salad.routes"));
router.use("/memberships", require("./membership.routes"));
router.use("/kitchens", require("./kitchen.routes"));
router.use("/admin", require("./admin.routes"));
router.use("/settings", require("./settings.routes"));
router.use("/banners", require("./banner.routes"));
router.use("/coupons", require("./coupon.routes"));
router.use("/uploads", require("./upload.routes"));

module.exports = router;
