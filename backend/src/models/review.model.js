const mongoose = require("mongoose");
const Schema = mongoose.Schema;

/**
 * A customer's review of one salad. Only customers with a delivered order containing the salad
 * can write one; each customer has at most one review per salad (editing replaces it).
 * The salad's `rating` / `reviews` numbers are recomputed from the published reviews.
 */
const ReviewSchema = new Schema({
    salad: { type: Schema.Types.ObjectId, ref: "salads", required: true },
    user: { type: Schema.Types.ObjectId, ref: "users", required: true },
    /** The delivered order that proves the purchase (latest one when reviewed again) */
    order: { type: Schema.Types.ObjectId, ref: "orders" },
    /** Public name, e.g. "Riya S." — saved at write time so the full name is never exposed */
    userName: { type: String, default: "Customer", maxlength: 60 },
    stars: { type: Number, min: 1, max: 5, required: true },
    comment: { type: String, default: "", maxlength: 500 },
    /** Hidden reviews don't show on the store and don't count in the salad rating */
    status: { type: String, enum: ["published", "hidden"], default: "published" },
    /** Where it came from: written by the customer, or copied from an old order rating */
    source: { type: String, enum: ["customer", "order"], default: "customer" },
    reply: {
        type: new Schema({
            text: { type: String, maxlength: 500, required: true },
            at: { type: Date, default: Date.now },
            by: { type: String, default: "" }
        }, { _id: false }),
        default: undefined
    },
    editedAt: { type: Date }
}, { timestamps: true });

ReviewSchema.index({ user: 1, salad: 1 }, { unique: true });
ReviewSchema.index({ salad: 1, status: 1, createdAt: -1 });
ReviewSchema.index({ status: 1, createdAt: -1 });

const ReviewModel = mongoose.model("reviews", ReviewSchema);
module.exports = ReviewModel;
