const mongoose = require("mongoose");
const Schema = mongoose.Schema;

/**
 * Saved delivery address with exact GPS coordinates (Swiggy / Zomato style).
 */
const AddressSchema = new Schema({
    label: { type: String, enum: ['Home', 'Work', 'Other'], default: 'Home' },
    houseNo: { type: String, trim: true, maxlength: 120, default: '' },
    landmark: { type: String, trim: true, maxlength: 160, default: '' },
    formattedAddress: { type: String, trim: true, maxlength: 400, required: true },
    area: { type: String, trim: true, maxlength: 160, default: '' },
    city: { type: String, trim: true, maxlength: 80, default: '' },
    state: { type: String, trim: true, maxlength: 80, default: '' },
    pincode: { type: String, trim: true, maxlength: 12, default: '' },
    lat: { type: Number, min: -90, max: 90 },
    lng: { type: Number, min: -180, max: 180 },
    isDefault: { type: Boolean, default: false }
}, { timestamps: true });

const UserSchema = new Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 80
    },
    phone: {
        type: String,
        required: false,
        trim: true
    },
    city: {
        type: String,
        required: false,
        trim: true
    },
    address: {
        type: String,
        required: false,
        trim: true
    },
    addresses: {
        type: [AddressSchema],
        default: []
    },
    // Optional: customers who sign in with their phone number (OTP) may have no email.
    // Uniqueness is enforced by a partial index (bottom of file) that ignores missing emails.
    email: {
        type: String,
        required: false,
        lowercase: true,
        trim: true,
        default: undefined
    },
    // true once the phone number was proven with an OTP (or set by the owner for a team login)
    phoneVerified: {
        type: Boolean,
        default: false
    },
    // Never returned by default. Use .select('+password') when it's really needed.
    password: {
        type: String,
        required: false,
        select: false
    },
    authProvider: {
        type: String,
        enum: ['local', 'google', 'phone'],
        default: 'local'
    },
    hasPassword: {
        type: Boolean,
        default: true
    },
    role: {
        type: String,
        // user = customer · kitchen = partner kitchen login · delivery = delivery partner (rider)
        // admin = store manager · super_admin = platform owner
        enum: ['user', 'kitchen', 'delivery', 'admin', 'super_admin', 'super admin'],
        default: 'user',
        set: function (val) {
            if (val === 'super admin' || val === 'superadmin') return 'super_admin';
            return val;
        }
    },
    // Only for role "kitchen": the partner kitchen this login belongs to.
    kitchen: {
        type: Schema.Types.ObjectId,
        ref: 'kitchens',
        default: null
    },
    // Only for role "delivery": vehicle, on-duty switch and last known GPS position.
    rider: {
        type: new Schema({
            vehicleType: { type: String, enum: ['bike', 'scooter', 'cycle', 'ev', 'other'], default: 'bike' },
            vehicleNumber: { type: String, trim: true, maxlength: 20, default: '' },
            isOnline: { type: Boolean, default: false },
            onlineSince: { type: Date },
            lat: { type: Number, min: -90, max: 90 },
            lng: { type: Number, min: -180, max: 180 },
            locationAt: { type: Date }
        }, { _id: false }),
        default: undefined
    },
    picture: {
        type: String,
        required: false
    },
    membership: {
        type: Schema.Types.ObjectId,
        ref: "memberships",
        required: false
    },
    membershipStartDate: {
        type: Date,
        required: false
    },
    membershipEndDate: {
        type: Date,
        required: false
    },
    membershipStatus: {
        type: String,
        enum: ['Active', 'Expired', 'Cancelled', 'None'],
        default: 'None'
    },
    ordersUsed: {
        type: Number,
        default: 0
    },
    // Legacy single refresh-token hash (older versions). Replaced by `sessions`.
    refreshToken: {
        type: String,
        required: false,
        select: false
    },
    // One entry per logged-in device. Only SHA-256 hashes of refresh tokens are stored.
    sessions: {
        type: [new Schema({
            sid: { type: String, required: true },
            hash: { type: String, required: true },
            prevHash: { type: String, default: '' },
            rotatedAt: { type: Date, default: Date.now },
            expiresAt: { type: Date, required: true },
            userAgent: { type: String, default: '', maxlength: 300 },
            createdAt: { type: Date, default: Date.now }
        }, { _id: false })],
        default: [],
        select: false
    },
    // Incremented whenever credentials change / account is blocked.
    // Every JWT carries this number, so bumping it instantly invalidates all old tokens.
    tokenVersion: {
        type: Number,
        default: 0
    },
    lastLoginAt: {
        type: Date
    },
    // Brute-force protection stored in the DB, so it works across every serverless instance
    failedLogins: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, default: null, select: false },
    // true once Google has confirmed the user owns this email
    emailVerified: { type: Boolean, default: false },
    isActive: {
        type: Boolean,
        default: true
    },
    isBlocked: {
        type: Boolean,
        default: false
    },
    isDeleted: {
        type: Boolean,
        default: false
    }
}, { timestamps: true });

UserSchema.index({ role: 1, isDeleted: 1 });
// One account per email; accounts without an email (phone sign-in) are ignored
UserSchema.index({ email: 1 }, { unique: true, name: 'email_unique_if_set', partialFilterExpression: { email: { $type: 'string' } } });
// One account per VERIFIED phone number (numbers typed at checkout are not verified and may repeat)
UserSchema.index({ phone: 1 }, { unique: true, name: 'phone_unique_if_verified', partialFilterExpression: { phoneVerified: true } });
UserSchema.index({ role: 1, 'rider.isOnline': 1 });

const UserModel = mongoose.model("users", UserSchema);
module.exports = UserModel;
