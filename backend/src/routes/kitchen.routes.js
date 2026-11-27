const router = require('express').Router();
const {
    listKitchens,
    createKitchen,
    updateKitchen,
    deleteKitchen,
    getMyKitchen,
    updateMyKitchen,
    listPayouts,
    createPayout,
    deletePayout,
    getMyPayouts
} = require('../controllers/kitchen.controller');
const { ensureAdmin, ensureSuperAdmin, ensureKitchen } = require('../middlewares/auth.middleware');

// Kitchen partner: own kitchen (keep before /:kitchenId)
router.get('/mine', ensureKitchen, getMyKitchen);
router.patch('/mine', ensureKitchen, updateMyKitchen);
router.get('/mine/payouts', ensureKitchen, getMyPayouts);

// Owner & managers
router.get('/', ensureAdmin, listKitchens);
router.post('/', ensureSuperAdmin, createKitchen);
router.put('/:kitchenId', ensureSuperAdmin, updateKitchen);
router.delete('/:kitchenId', ensureSuperAdmin, deleteKitchen);

// Payouts: managers can view, only the owner records or removes money
router.get('/:kitchenId/payouts', ensureAdmin, listPayouts);
router.post('/:kitchenId/payouts', ensureSuperAdmin, createPayout);
router.delete('/:kitchenId/payouts/:payoutId', ensureSuperAdmin, deletePayout);

module.exports = router;
