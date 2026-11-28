const router = require("express").Router();
const {
    getSaladReviews,
    getOrderReviews,
    upsertReview,
    deleteMyReview,
    listReviewsAdmin,
    updateReviewAdmin,
    deleteReviewAdmin
} = require("../controllers/review.controller");
const { ensureAuthenticated, ensureAdmin, ensureSuperAdmin } = require("../middlewares/auth.middleware");
const { rateLimit } = require("../middlewares/security.middleware");

const reviewLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 30, message: "Too many reviews in a short time. Please wait a few minutes." });

// Admin panel (before "/:reviewId" so "admin" is never read as an id)
router.get("/admin/all", ensureAdmin, listReviewsAdmin);
router.patch("/admin/:reviewId", ensureAdmin, updateReviewAdmin);
router.delete("/admin/:reviewId", ensureSuperAdmin, deleteReviewAdmin);

// Public: written reviews + rating summary on the salad page
router.get("/salad/:saladId", getSaladReviews);

// Customer
router.get("/order/:orderId", ensureAuthenticated, getOrderReviews);
router.post("/", ensureAuthenticated, reviewLimiter, upsertReview);
router.delete("/:reviewId", ensureAuthenticated, deleteMyReview);

module.exports = router;
