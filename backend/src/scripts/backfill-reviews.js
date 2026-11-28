/**
 * One-time: turns existing order ratings into salad reviews and recomputes every salad's rating.
 *
 * Before the reviews module, an order rating was folded straight into salad.rating / salad.reviews,
 * and admins could also type those numbers by hand. Now they are computed from the `reviews`
 * collection, so this copies each rated order's stars to the salads in it (stars-only reviews,
 * source "order"; a newer order rating replaces an older one for the same customer + salad) and
 * then sets every salad's rating from its reviews. Salads with no reviews show "New".
 *
 * Usage (from /backend):
 *   node src/scripts/backfill-reviews.js            # dry run: prints what would change, writes nothing
 *   node src/scripts/backfill-reviews.js --apply    # writes to the database
 *
 * NOTE: dev and prod .env files point at the same MongoDB — --apply changes the live store.
 */
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const envPath = ['../../.env.local', '../../.env', '../../.env.production']
    .map(p => path.resolve(__dirname, p))
    .find(p => fs.existsSync(p));
if (envPath) dotenv.config({ path: envPath });

const OrderModel = require('../models/order.model');
const UserModel = require('../models/user.model');
const SaladModel = require('../models/salad.model');
const ReviewModel = require('../models/review.model');
const { applyOrderRating, recomputeSaladRating } = require('../services/review.service');

const APPLY = process.argv.includes('--apply');

const run = async () => {
    if (!process.env.MONGODB_URL) throw new Error('MONGODB_URL is not set');
    await mongoose.connect(process.env.MONGODB_URL);
    console.log(APPLY ? '⚠️  APPLY mode — writing to the database' : 'Dry run — nothing will be written (add --apply to write)');

    const orders = await OrderModel.find({ 'rating.stars': { $gte: 1 } })
        .select('userId items rating')
        .sort({ 'rating.at': 1 })
        .lean();
    const users = await UserModel.find({ _id: { $in: [...new Set(orders.map(o => String(o.userId)))] } }).select('name').lean();
    const nameOf = new Map(users.map(u => [String(u._id), u.name]));
    const customerReviews = await ReviewModel.find({ source: 'customer' }).select('user salad stars status').lean();
    const written = new Set(customerReviews.map(r => `${r.user}:${r.salad}`));

    // Latest order rating per customer + salad (customer-written reviews win)
    const latest = new Map();
    orders.forEach((o) => {
        o.items.filter(i => i.itemType !== 'membership' && i.productId).forEach((i) => {
            const key = `${o.userId}:${i.productId}`;
            if (!written.has(key)) latest.set(key, { salad: String(i.productId), stars: o.rating.stars });
        });
    });
    console.log(`Rated orders: ${orders.length} · customer + salad pairs from them: ${latest.size} · customer-written reviews: ${customerReviews.length}`);

    // Preview the new numbers per salad
    const salads = await SaladModel.find().select('name rating reviews').sort({ name: 1 }).lean();
    const agg = new Map();
    const add = (salad, stars) => {
        const a = agg.get(salad) || { sum: 0, n: 0 };
        a.sum += stars; a.n += 1;
        agg.set(salad, a);
    };
    latest.forEach(v => add(v.salad, v.stars));
    customerReviews.filter(r => r.status === 'published').forEach(r => add(String(r.salad), r.stars));
    console.log('\nSalad                                   now            →  after');
    salads.forEach((s) => {
        const a = agg.get(String(s._id));
        const after = a ? `${(Math.round((a.sum / a.n) * 10) / 10).toFixed(1)} (${a.n})` : 'New (0)';
        const now = s.reviews ? `${Number(s.rating || 0).toFixed(1)} (${s.reviews})` : 'New (0)';
        console.log(`${String(s.name).slice(0, 38).padEnd(40)}${now.padEnd(15)}→  ${after}`);
    });

    if (!APPLY) {
        console.log('\nDry run finished. Run again with --apply to write these changes.');
        return;
    }

    for (const o of orders) {
        await applyOrderRating({
            userId: o.userId,
            userName: nameOf.get(String(o.userId)) || '',
            orderId: o._id,
            stars: o.rating.stars,
            saladIds: o.items.filter(i => i.itemType !== 'membership' && i.productId).map(i => String(i.productId)),
            at: o.rating.at ? new Date(o.rating.at) : new Date()
        });
    }
    for (const s of salads) await recomputeSaladRating(s._id);
    console.log(`\n✅ Done: ${await ReviewModel.countDocuments()} reviews in total, ${salads.length} salads recomputed.`);
};

run()
    .catch((err) => { console.error('❌ Backfill failed:', err.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
