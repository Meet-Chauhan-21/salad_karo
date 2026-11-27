const router = require("express").Router();
const {
    signup,
    login,
    logout,
    logoutAllDevices,
    refreshAccessToken,
    googleLogin,
    googleRegisterRemoved,
    getMe,
    updateProfile,
    changePassword,
    listAddresses,
    addAddress,
    updateAddress,
    deleteAddress
} = require("../controllers/auth.controller");
const { getUsers, updateUserStatus } = require("../controllers/customer.controller");
const { ensureAuthenticated, ensureAdmin } = require("../middlewares/auth.middleware");
const { rateLimit } = require("../middlewares/security.middleware");

// Brute-force protection: per IP + email for password login, per IP for the rest.
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: "Too many login attempts. Please try again in 15 minutes.",
    keyGenerator: (req) => `${req.ip}:${String(req.body?.email || "").toLowerCase().slice(0, 100)}`
});
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, message: "Too many requests. Please slow down." });
const signupLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, message: "Too many accounts created. Please try later." });
const refreshLimiter = rateLimit({ windowMs: 60 * 1000, max: 30 });

// Public
router.post("/signup", signupLimiter, signup);
router.post("/login", loginLimiter, login);
router.post("/google", authLimiter, googleLogin);
router.post("/google-login", authLimiter, googleLogin);       // backwards compatible alias
router.post("/google-register", googleRegisterRemoved);       // removed (was insecure)
router.post("/refresh", refreshLimiter, refreshAccessToken);
router.post("/logout", logout);

// Logged-in user
router.get("/me", ensureAuthenticated, getMe);
router.put("/update-profile", ensureAuthenticated, updateProfile);
router.put("/change-password", ensureAuthenticated, authLimiter, changePassword);
router.post("/logout-all", ensureAuthenticated, logoutAllDevices);

router.get("/addresses", ensureAuthenticated, listAddresses);
router.post("/addresses", ensureAuthenticated, addAddress);
router.put("/addresses/:addressId", ensureAuthenticated, updateAddress);
router.delete("/addresses/:addressId", ensureAuthenticated, deleteAddress);

// Legacy admin user-management routes (now admin-only; previously any logged-in user could list all users)
router.get("/users", ensureAdmin, getUsers);
router.patch("/users/:id/status", ensureAdmin, updateUserStatus);

module.exports = router;
