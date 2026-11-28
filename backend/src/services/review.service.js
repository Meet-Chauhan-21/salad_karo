const mongoose = require("mongoose");
const ReviewModel = require("../models/review.model");
const SaladModel = require("../models/salad.model");

/** "Riya Shah" → "Riya S." (the full name is never shown publicly). */
const publicName = (name) => {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "Customer";
    const first = parts[0].slice(0, 30);
    return parts.length > 1 ? `${first} ${parts[parts.length - 1][0].toUpperCase()}.` : first;
};

/** Average stars, count and 1–5 breakdown of a salad's published reviews. */
const ratingSummary = async (saladId) => {
    const salad = new mongoose.Types.ObjectId(String(saladId));
    const rows = await ReviewModel.aggregate([
        { $match: { salad, status: "published" } },
        {
            $group: {
                _id: "$stars",
                count: { $sum: 1 },
                withText: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ["$comment", ""] } }, 0] }, 1, 0] } }
            }
        }
    ]);
    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let count = 0;
    let total = 0;
    let withText = 0;
    rows.forEach((r) => {
        distribution[r._id] = r.count;
        count += r.count;
        total += r._id * r.count;
        withText += r.withText;
    });
    return { average: count ? Math.round((total / count) * 10) / 10 : 0, count, withText, distribution };
};

/** Writes the salad's public rating / review count from its published reviews. */
const recomputeSaladRating = async (saladId) => {
    const { average, count } = await ratingSummary(saladId);
    await SaladModel.updateOne({ _id: saladId }, { $set: { rating: average, reviews: count } });
    return { average, count };
};

/**
 * An order rating also rates each salad in it, as a stars-only review (source "order") — unless the
 * customer already wrote their own review of that salad, which always wins. The latest order rating
 * replaces an older order-sourced one (call in date order). Returns the salad ids that were recomputed.
 */
const applyOrderRating = async ({ userId, userName, orderId, stars, saladIds, at = new Date() }) => {
    const ids = [...new Set((saladIds || []).map(String))].filter((id) => mongoose.isValidObjectId(id));
    if (!ids.length) return [];
    const existing = await ReviewModel.find({ user: userId, salad: { $in: ids } }).select("salad source").lean();
    const bySalad = new Map(existing.map((r) => [String(r.salad), r]));
    const ops = [];
    ids.forEach((id) => {
        if (bySalad.get(id)?.source === "customer") return;
        ops.push({
            updateOne: {
                filter: { user: userId, salad: id },
                update: {
                    $set: { stars, order: orderId, userName: publicName(userName), source: "order", comment: "", updatedAt: at },
                    $setOnInsert: { status: "published", createdAt: at }
                },
                upsert: true,
                timestamps: false // keep the rating's own date (matters for old ratings copied by the backfill)
            }
        });
    });
    if (ops.length) await ReviewModel.bulkWrite(ops, { ordered: false });
    await Promise.all(ids.map((id) => recomputeSaladRating(id)));
    return ids;
};

module.exports = { publicName, ratingSummary, recomputeSaladRating, applyOrderRating };
