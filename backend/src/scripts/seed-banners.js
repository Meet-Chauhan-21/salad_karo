/**
 * Adds the ready-made animated banners (hero slides, offer cards, strip, welcome popup).
 * Each banner is added only once, so running it again is safe.
 *
 *   npm run seed:banners
 *
 * Same as Admin → Home page & banners → "Add ready-made animated banners".
 * NOTE: development and production may share one database — this writes to the DB in MONGODB_URL.
 */
const mongoose = require('mongoose');
const { loadEnv } = require('../config/env.config');

loadEnv();

const { addStarterBanners } = require('../services/starterBanners.service');

(async () => {
    if (!process.env.MONGODB_URL) {
        console.error('❌ MONGODB_URL is not set');
        process.exit(1);
    }
    try {
        await mongoose.connect(process.env.MONGODB_URL);
        const added = await addStarterBanners();
        console.log(added ? `✅ Added ${added} animated banner(s)` : 'ℹ️  The ready-made banners already exist — nothing changed');
        process.exit(0);
    } catch (err) {
        console.error('Seeding banners failed:', err.message);
        process.exit(1);
    }
})();
