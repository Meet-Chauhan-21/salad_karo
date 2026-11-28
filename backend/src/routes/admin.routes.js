const router = require('express').Router();
const {
    getAdminProfile,
    updateAdminProfile,
    updateAdminCredentials,
    createAdmin,
    getAdmins,
    updateAdmin,
    toggleBlockAdmin,
    deleteAdmin,
    forceLogoutAdmin
} = require('../controllers/staff.controller');
const { getUsers, getUserDetail, updateUserStatus } = require('../controllers/customer.controller');
const { getDashboard } = require('../controllers/dashboard.controller');
const { getAdminSettings, updateSettings, updateStorefront } = require('../controllers/settings.controller');
const { ensureAdmin, ensureSuperAdmin, ensureStaff, ensurePanel } = require('../middlewares/auth.middleware');
const { rateLimit } = require('../middlewares/security.middleware');

const credentialsLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: "Too many attempts. Please try again later." });

// Dashboard (kitchen partners get a dashboard scoped to their kitchen)
router.get('/dashboard', ensureStaff, getDashboard);

// Own profile & login credentials (every panel role, riders included)
router.get('/profile', ensurePanel, getAdminProfile);
router.put('/profile', ensurePanel, updateAdminProfile);
router.put('/profile/credentials', ensurePanel, credentialsLimiter, updateAdminCredentials);

// Customers (Admin + Super Admin)
router.get('/users', ensureAdmin, getUsers);
router.get('/users/:userId', ensureAdmin, getUserDetail);
router.patch('/users/:userId/status', ensureAdmin, updateUserStatus);

// Store settings: managers can view, only the Super Admin can change
router.get('/settings', ensureAdmin, getAdminSettings);
router.put('/settings', ensureSuperAdmin, updateSettings);
// Home page content (announcement, hero, sections, category photos): managers + owner
router.put('/storefront', ensureAdmin, updateStorefront);

// Team: managers & kitchen logins (Super Admin only)
router.get('/all', ensureSuperAdmin, getAdmins);
router.post('/create', ensureSuperAdmin, createAdmin);
router.put('/update/:adminId', ensureSuperAdmin, updateAdmin);
router.patch('/block/:adminId', ensureSuperAdmin, toggleBlockAdmin);
router.post('/force-logout/:adminId', ensureSuperAdmin, forceLogoutAdmin);
router.delete('/delete/:adminId', ensureSuperAdmin, deleteAdmin);

module.exports = router;
