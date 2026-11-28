const mongoose = require("mongoose");
const ReviewModel = require("../models/review.model");
const SaladModel = require("../models/salad.model");
const OrderModel = require("../models/order.model");
const { str, isObjectId, escapeRegex } = require("../utils/validate.utils");
const { publicName, ratingSummary, recomputeSaladRating } = require("../services/review.service");

const SORTS = {
    recent: { createdAt: -1 },
    high: { stars: -1, createdAt: -1 },
    low: { stars: 1, createdAt: -1 }
};

/** What everyone can see on the salad page. */
const publicView = (r) => ({
    _id: r._id,
    userName: r.userName || "Customer",
    stars: r.stars,
    comment: r.comment || "",
    reply: r.reply?.text ? { text: r.reply.text, at: r.reply.at } : undefined,
    createdAt: r.createdAt,
    edited: Boolean(r.editedAt)
});

/** The customer's own review (adds the moderation status). */
const ownView = (r) => ({ ...publicView(r), salad: r.salad, status: r.status });

/** Panel view: who wrote it, for which salad and order. */
const adminView = (r) => ({
    _id: r._id,
    salad: r.salad && typeof r.salad === "object" && r.salad.name !== undefined
        ? { _id: r.salad._id, name: r.salad.name, image: r.salad.image }
        : { _id: r.salad, name: "Removed salad", image: "" },
    customer: r.user && typeof r.user === "object" && r.user.name !== undefined
        ? { _id: r.user._id, name: r.user.name, email: r.user.email || "", phone: r.user.phone || "" }
        : { _id: r.user, name: r.userName || "Customer", email: "", phone: "" },
    userName: r.userName,
    order: r.order,
    stars: r.stars,
    comment: r.comment || "",
    status: r.status,
    source: r.source,
    reply: r.reply?.text ? r.reply : undefined,
    createdAt: r.createdAt,
    editedAt: r.editedAt
});

const saladItemsOf = (order) => {
    const seen = new Map();
    order.items.forEach((i) => {
        if (i.itemType === "membership" || !i.productId) return;
        const id = String(i.productId);
        if (!seen.has(id)) seen.set(id, { saladId: id, name: i.name, image: i.image || "" });
    });
    return [...seen.values()];
};

/* ------------------------------------------------------------------ */
/*  Public                                                             */
/* ------------------------------------------------------------------ */

/** GET /reviews/salad/:saladId?sort=recent|high|low&page=1&limit=10 — written reviews + rating summary. */
const getSaladReviews = async (req, res) => {
    try {
        const { saladId } = req.params;
        if (!isObjectId(saladId)) return res.status(400).json({ success: false, message: "Invalid salad id" });
        const sort = SORTS[req.query.sort] ? req.query.sort : "recent";
        const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
        const limit = Math.min(20, Math.max(1, Math.floor(Number(req.query.limit)) || 10));

        const filter = { salad: new mongoose.Types.ObjectId(saladId), status: "published", comment: { $nin: ["", null] } };
        const [rows, summary] = await Promise.all([
            ReviewModel.find(filter).sort(SORTS[sort]).skip((page - 1) * limit).limit(limit + 1).lean(),
            ratingSummary(saladId)
        ]);

        res.status(200).json({
            success: true,
            summary,
            reviews: rows.slice(0, limit).map(publicView),
            page,
            hasMore: rows.length > limit
        });
    } catch (err) {
        console.error("Salad reviews error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Customer                                                           */
/* ------------------------------------------------------------------ */

/** GET /reviews/order/:orderId — the salads in one of my orders, with my review of each (if any). */
const getOrderReviews = async (req, res) => {
    try {
        const { orderId } = req.params;
        if (!isObjectId(orderId)) return res.status(400).json({ success: false, message: "Invalid order id" });
        const order = await OrderModel.findOne({ _id: orderId, userId: req.dbUser._id }).select("items status").lean();
        if (!order) return res.status(404).json({ success: false, message: "Order not found" });

        const items = saladItemsOf(order);
        const mine = items.length
            ? await ReviewModel.find({ user: req.dbUser._id, salad: { $in: items.map((i) => i.saladId) } }).lean()
            : [];
        const bySalad = new Map(mine.map((r) => [String(r.salad), r]));

        res.status(200).json({
            success: true,
            canReview: order.status === "Delivered",
            items: items.map((i) => ({ ...i, review: bySalad.has(i.saladId) ? ownView(bySalad.get(i.saladId)) : null }))
        });
    } catch (err) {
        console.error("Order reviews error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/**
 * POST /reviews { saladId, orderId?, stars, comment? } — write or update my review of a salad.
 * Allowed only after an order containing that salad was delivered to me.
 */
const upsertReview = async (req, res) => {
    try {
        const saladId = str(req.body?.saladId, 24);
        const orderId = str(req.body?.orderId, 24);
        const stars = Math.round(Number(req.body?.stars));
        const comment = str(req.body?.comment, 500);

        if (!isObjectId(saladId)) return res.status(400).json({ success: false, message: "Invalid salad" });
        if (orderId && !isObjectId(orderId)) return res.status(400).json({ success: false, message: "Invalid order" });
        if (!Number.isFinite(stars) || stars < 1 || stars > 5) return res.status(400).json({ success: false, message: "Choose 1 to 5 stars" });

        const saladOid = new mongoose.Types.ObjectId(saladId);
        const orderFilter = { userId: req.dbUser._id, status: "Delivered", "items.productId": saladOid };
        if (orderId) orderFilter._id = orderId;
        const order = await OrderModel.findOne(orderFilter).sort({ orderDate: -1 }).select("_id").lean();
        if (!order) return res.status(403).json({ success: false, message: "You can review a salad once an order with it has been delivered to you" });
        if (!(await SaladModel.exists({ _id: saladOid }))) return res.status(404).json({ success: false, message: "This salad is no longer on the menu" });

        const fields = { stars, comment, order: order._id, userName: publicName(req.dbUser.name), source: "customer" };
        let review = await ReviewModel.findOne({ user: req.dbUser._id, salad: saladOid });
        const isNew = !review;
        // Writing over a stars-only review copied from an order rating is a first review, not an edit
        const isEdit = !!review && review.source === "customer";
        if (review) {
            Object.assign(review, fields, isEdit ? { editedAt: new Date() } : {});
            await review.save();
        } else {
            try {
                review = await ReviewModel.create({ ...fields, user: req.dbUser._id, salad: saladOid });
            } catch (e) {
                if (e?.code === 11000) return res.status(409).json({ success: false, message: "You have already reviewed this salad. Please refresh and edit it." });
                throw e;
            }
        }

        await recomputeSaladRating(saladOid);
        res.status(isNew ? 201 : 200).json({
            success: true,
            message: isEdit ? "Your review was updated" : "Thanks for your review!",
            review: ownView(review.toObject())
        });
    } catch (err) {
        console.error("Save review error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** DELETE /reviews/:reviewId — remove my own review. */
const deleteMyReview = async (req, res) => {
    try {
        const { reviewId } = req.params;
        if (!isObjectId(reviewId)) return res.status(400).json({ success: false, message: "Invalid review id" });
        const review = await ReviewModel.findOneAndDelete({ _id: reviewId, user: req.dbUser._id }).lean();
        if (!review) return res.status(404).json({ success: false, message: "Review not found" });
        await recomputeSaladRating(review.salad);
        res.status(200).json({ success: true, message: "Review removed" });
    } catch (err) {
        console.error("Delete review error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Admin panel                                                        */
/* ------------------------------------------------------------------ */

/** GET /reviews/admin/all?status=&stars=&saladId=&q= — newest first (up to 300) plus counts. */
const listReviewsAdmin = async (req, res) => {
    try {
        const filter = {};
        if (["published", "hidden"].includes(req.query.status)) filter.status = req.query.status;
        const stars = Number(req.query.stars);
        if ([1, 2, 3, 4, 5].includes(stars)) filter.stars = stars;
        if (isObjectId(req.query.saladId)) filter.salad = new mongoose.Types.ObjectId(req.query.saladId);
        const q = str(req.query.q, 80);
        if (q) {
            const re = new RegExp(escapeRegex(q), "i");
            filter.$or = [{ comment: re }, { userName: re }];
        }

        const [rows, statusAgg, avgAgg] = await Promise.all([
            ReviewModel.find(filter).sort({ createdAt: -1 }).limit(300)
                .populate("salad", "name image")
                .populate("user", "name email phone")
                .lean(),
            ReviewModel.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
            ReviewModel.aggregate([
                { $match: { status: "published" } },
                {
                    $group: {
                        _id: null,
                        avg: { $avg: "$stars" },
                        withText: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ["$comment", ""] } }, 0] }, 1, 0] } },
                        low: { $sum: { $cond: [{ $lte: ["$stars", 2] }, 1, 0] } }
                    }
                }
            ])
        ]);

        const byStatus = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));
        res.status(200).json({
            success: true,
            reviews: rows.map(adminView),
            counts: {
                all: (byStatus.published || 0) + (byStatus.hidden || 0),
                published: byStatus.published || 0,
                hidden: byStatus.hidden || 0,
                withText: avgAgg[0]?.withText || 0,
                low: avgAgg[0]?.low || 0
            },
            average: avgAgg[0]?.avg ? Math.round(avgAgg[0].avg * 10) / 10 : 0
        });
    } catch (err) {
        console.error("Admin reviews error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** PATCH /reviews/admin/:reviewId { status?, reply? } — hide / publish, or reply ('' removes the reply). */
const updateReviewAdmin = async (req, res) => {
    try {
        const { reviewId } = req.params;
        if (!isObjectId(reviewId)) return res.status(400).json({ success: false, message: "Invalid review id" });
        const review = await ReviewModel.findById(reviewId);
        if (!review) return res.status(404).json({ success: false, message: "Review not found" });

        const body = req.body || {};
        let statusChanged = false;
        if (body.status !== undefined) {
            if (!["published", "hidden"].includes(body.status)) return res.status(400).json({ success: false, message: "Invalid status" });
            statusChanged = body.status !== review.status;
            review.status = body.status;
        }
        if (body.reply !== undefined) {
            const text = str(body.reply, 500);
            review.reply = text ? { text, at: new Date(), by: req.dbUser?.name || "" } : undefined;
        }
        await review.save();
        if (statusChanged) await recomputeSaladRating(review.salad);

        const fresh = await ReviewModel.findById(review._id).populate("salad", "name image").populate("user", "name email phone").lean();
        const message = statusChanged
            ? (review.status === "hidden" ? "Review hidden from the store" : "Review is visible on the store again")
            : body.reply !== undefined ? (review.reply ? "Reply saved" : "Reply removed") : "Review updated";
        res.status(200).json({ success: true, message, review: adminView(fresh) });
    } catch (err) {
        console.error("Update review error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** DELETE /reviews/admin/:reviewId — permanently remove (Super Admin only). */
const deleteReviewAdmin = async (req, res) => {
    try {
        const { reviewId } = req.params;
        if (!isObjectId(reviewId)) return res.status(400).json({ success: false, message: "Invalid review id" });
        const review = await ReviewModel.findByIdAndDelete(reviewId).lean();
        if (!review) return res.status(404).json({ success: false, message: "Review not found" });
        await recomputeSaladRating(review.salad);
        res.status(200).json({ success: true, message: "Review deleted" });
    } catch (err) {
        console.error("Delete review (admin) error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

module.exports = {
    getSaladReviews,
    getOrderReviews,
    upsertReview,
    deleteMyReview,
    listReviewsAdmin,
    updateReviewAdmin,
    deleteReviewAdmin
};
