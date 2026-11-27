const router = require("express").Router();
const { getPublicSettings } = require("../controllers/settings.controller");

// Public store configuration (tax, delivery fee, store open/closed, payment methods...)
router.get("/", getPublicSettings);

module.exports = router;
