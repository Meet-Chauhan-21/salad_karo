const router = require("express").Router();
const {
    quoteOrder,
    createOrder,
    createRazorpayOrder,
    verifyRazorpayPayment,
    cancelPendingPayment,
    getMyOrders,
    getUserOrders,
    getOrderById,
    cancelMyOrder,
    getAllOrders,
    updateOrderStatus,
    assignOrderKitchen,
    rejectOrder,
    rateOrder,
    bulkOrders,
    razorpayWebhook,
    retryRefund
} = require("../controllers/order.controller");
const { ensureAuthenticated, ensureAdmin, ensureStaff, ensureKitchen } = require("../middlewares/auth.middleware");
const { rateLimit } = require("../middlewares/security.middleware");

const orderLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 30, message: "Too many order attempts. Please wait a few minutes." });

// Razorpay → server (no login; verified with RAZORPAY_WEBHOOK_SECRET)
router.post("/razorpay/webhook", razorpayWebhook);

// Customer
router.post("/quote", ensureAuthenticated, quoteOrder);
router.post("/create", ensureAuthenticated, orderLimiter, createOrder);
router.post("/razorpay/create-order", ensureAuthenticated, orderLimiter, createRazorpayOrder);
router.post("/razorpay/verify-payment", ensureAuthenticated, verifyRazorpayPayment);
router.post("/razorpay/cancel", ensureAuthenticated, cancelPendingPayment);
router.get("/my", ensureAuthenticated, getMyOrders);
router.get("/user/:email", ensureAuthenticated, getUserOrders); // legacy
router.post("/:orderId/cancel", ensureAuthenticated, cancelMyOrder);
router.post("/:orderId/rate", ensureAuthenticated, rateOrder);

// Panel: kitchens see only their own orders, managers & owner see everything
router.get("/all", ensureStaff, getAllOrders);
router.put("/update-status/:orderId", ensureStaff, updateOrderStatus);
router.post("/:orderId/assign", ensureAdmin, assignOrderKitchen);
// Bulk: change status / mark cash collected / send to kitchen / delete (delete = Super Admin only)
router.post("/bulk", ensureAdmin, bulkOrders);
router.post("/:orderId/refund", ensureAdmin, retryRefund);
router.post("/:orderId/reject", ensureKitchen, rejectOrder);

// Must be last so it doesn't shadow the routes above
router.get("/:orderId", ensureAuthenticated, getOrderById);

module.exports = router;
