const express = require('express');
const router = express.Router();
const MembershipController = require('../controllers/membership.controller');
const { ensureAdmin, ensureSuperAdmin } = require('../middlewares/auth.middleware');

// Public
router.get('/all', MembershipController.getPublicPlans);

// Admin
router.get('/admin/all', ensureAdmin, MembershipController.getAllPlans);
router.post('/create', ensureAdmin, MembershipController.createPlan);
router.put('/update/:id', ensureAdmin, MembershipController.updatePlan);
router.put('/toggle-status/:id', ensureAdmin, MembershipController.togglePlanStatus);
router.get('/subscriptions', ensureAdmin, MembershipController.getAllSubscriptions);
router.put('/update-status/:userId', ensureAdmin, MembershipController.updateSubscriptionStatus);

// Deleting a plan is destructive — Super Admin only
router.delete('/delete/:id', ensureSuperAdmin, MembershipController.deletePlan);

module.exports = router;
