const mongoose = require("mongoose");
const Schema = mongoose.Schema;

/**
 * Money the platform owner has paid to a partner kitchen OR a delivery partner (rider).
 * Balance due = earnings from delivered orders − sum of payouts.
 * Exactly one of `kitchen` / `rider` is set.
 */
const PayoutSchema = new Schema({
    kitchen: { type: Schema.Types.ObjectId, ref: 'kitchens', default: null, index: true },
    rider: { type: Schema.Types.ObjectId, ref: 'users', default: null, index: true },
    amount: { type: Number, required: true, min: 1, max: 10000000 },
    method: { type: String, enum: ['UPI', 'Bank transfer', 'Cash', 'Other'], default: 'UPI' },
    reference: { type: String, trim: true, maxlength: 80, default: '' },   // UTR / transaction id
    note: { type: String, trim: true, maxlength: 200, default: '' },
    paidAt: { type: Date, default: Date.now },
    by: { type: String, default: '' }                                     // owner's email
}, { timestamps: true });

PayoutSchema.index({ kitchen: 1, paidAt: -1 });
PayoutSchema.index({ rider: 1, paidAt: -1 });

const PayoutModel = mongoose.model("payouts", PayoutSchema);
module.exports = PayoutModel;
