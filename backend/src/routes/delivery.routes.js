const router = require("express").Router();
const {
    getRiderBoard,
    updateRiderStatus,
    updateRiderLocation,
    acceptOrder,
    pickupOrder,
    deliverOrder,
    releaseOrder,
    getMyRiderPayouts,
    listRiders,
    assignOrderRider,
    setRiderOnline,
    listRiderPayouts,
    createRiderPayout,
    deleteRiderPayout
} = require("../controllers/delivery.controller");
const { ensureRider, ensureAdmin, ensureSuperAdmin } = require("../middlewares/auth.middleware");
const { rateLimit } = require("../middlewares/security.middleware");

// Phones send a GPS fix every ~15 s; allow some slack for several riders behind one network.
const locationLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, keyGenerator: (req) => `${req.ip}:${req.cookies?.accessToken ? req.cookies.accessToken.slice(-16) : ''}` });
const deliverLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 20, message: "Too many attempts. Please wait a few minutes." });

// Delivery partner app
router.get("/board", ensureRider, getRiderBoard);
router.patch("/me", ensureRider, updateRiderStatus);
router.post("/location", ensureRider, locationLimiter, updateRiderLocation);
router.get("/me/payouts", ensureRider, getMyRiderPayouts);
router.post("/orders/:orderId/accept", ensureRider, acceptOrder);
router.post("/orders/:orderId/pickup", ensureRider, pickupOrder);
router.post("/orders/:orderId/deliver", ensureRider, deliverLimiter, deliverOrder);
router.post("/orders/:orderId/release", ensureRider, releaseOrder);

// Owner & managers
router.get("/riders", ensureAdmin, listRiders);
router.post("/orders/:orderId/assign", ensureAdmin, assignOrderRider);
router.patch("/riders/:riderId/online", ensureAdmin, setRiderOnline);
router.get("/riders/:riderId/payouts", ensureAdmin, listRiderPayouts);
router.post("/riders/:riderId/payouts", ensureSuperAdmin, createRiderPayout);
router.delete("/riders/:riderId/payouts/:payoutId", ensureSuperAdmin, deleteRiderPayout);

module.exports = router;
