const mongoose = require("mongoose");
const Schema = mongoose.Schema;

/**
 * One-time passwords for phone sign-in (one document per phone + purpose).
 *  - Only an HMAC of the code is stored, never the code itself.
 *  - `codeExpiresAt` limits how long a code works; wrong guesses are counted in `attempts`.
 *  - `sends` / `windowStart` limit how many SMS one number can get per hour.
 *  - MongoDB deletes the document automatically at `expiresAt` (TTL index).
 */
const OtpSchema = new Schema({
    phone: { type: String, required: true },                        // 10-digit Indian mobile
    purpose: { type: String, enum: ['login', 'link'], default: 'login' },
    codeHash: { type: String, required: true },
    codeExpiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    sends: { type: Number, default: 1 },
    windowStart: { type: Date, default: Date.now },
    lastSentAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    // Only for purpose "link": the logged-in account that asked to verify this number
    userId: { type: Schema.Types.ObjectId, ref: 'users', default: null },
    ip: { type: String, default: '' }
}, { timestamps: true });

OtpSchema.index({ phone: 1, purpose: 1 }, { unique: true });
OtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const OtpModel = mongoose.model("otps", OtpSchema);
module.exports = OtpModel;
