const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const UserModel = require("../models/user.model");

/**
 * JWT helpers.
 *  - Access token: short lived (default 15m), httpOnly cookie (Bearer header also accepted).
 *  - Refresh token: long lived (default 7d), httpOnly cookie scoped to /api/auth,
 *    rotated on every use. One session per device, max 10 devices.
 *  - Only SHA-256 hashes of refresh tokens are stored in the DB.
 *  - Every token carries `tv` (tokenVersion). Bumping user.tokenVersion revokes all tokens at once.
 */

const JWT_ALGORITHM = "HS256";
const ACCESS_TOKEN_EXPIRY = process.env.ACCESS_TOKEN_EXPIRY || "15m";
const REFRESH_TOKEN_EXPIRY = process.env.REFRESH_TOKEN_EXPIRY || "7d";
const MAX_SESSIONS = 10;
// When two tabs refresh at the same moment, the "loser" presents the previous token.
// Accept it for a short grace period instead of logging the user out.
const ROTATION_GRACE_MS = 60 * 1000;

const normalizeRole = (r) => {
    if (!r) return 'user';
    const s = String(r).trim().toLowerCase().replace(/\s+/g, '_');
    if (s === 'superadmin') return 'super_admin';
    return s;
};

const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

// "15m" / "7d" / "3600" -> milliseconds
const expiryToMs = (value, fallbackMs) => {
    if (!value) return fallbackMs;
    const match = String(value).trim().match(/^(\d+)\s*([smhd])?$/i);
    if (!match) return fallbackMs;
    const n = Number(match[1]);
    const unit = (match[2] || 's').toLowerCase();
    const mult = { s: 1000, m: 60 * 1000, h: 60 * 60 * 1000, d: 24 * 60 * 60 * 1000 }[unit];
    return n * mult;
};

const ACCESS_MS = expiryToMs(ACCESS_TOKEN_EXPIRY, 15 * 60 * 1000);
const REFRESH_MS = expiryToMs(REFRESH_TOKEN_EXPIRY, 7 * 24 * 60 * 60 * 1000);

const isProduction = process.env.NODE_ENV === "production";

// The frontend calls the API through a same-origin proxy (Vite in dev, Vercel rewrite in prod),
// so cookies are first-party and SameSite=Lax works. Set COOKIE_SAMESITE=none only if the
// frontend calls the backend domain directly (cross-site).
const sameSite = (process.env.COOKIE_SAMESITE || "lax").toLowerCase();

const baseCookieOptions = {
    httpOnly: true,
    secure: isProduction || sameSite === "none",
    sameSite
};

const accessCookieOptions = { ...baseCookieOptions, path: "/", maxAge: ACCESS_MS };
const refreshCookieOptions = { ...baseCookieOptions, path: "/api/auth", maxAge: REFRESH_MS };

const signAccessToken = (user) => jwt.sign(
    { _id: String(user._id), email: user.email, role: normalizeRole(user.role), tv: user.tokenVersion || 0 },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: ACCESS_TOKEN_EXPIRY, algorithm: JWT_ALGORITHM }
);

const signRefreshToken = (user, sid) => jwt.sign(
    { _id: String(user._id), tv: user.tokenVersion || 0, sid, jti: crypto.randomBytes(12).toString("hex") },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: REFRESH_TOKEN_EXPIRY, algorithm: JWT_ALGORITHM }
);

const verifyAccessToken = (token) => jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: [JWT_ALGORITHM] });
const verifyRefreshToken = (token) => jwt.verify(token, process.env.JWT_REFRESH_SECRET, { algorithms: [JWT_ALGORITHM] });

/**
 * Creates a NEW device session (login / signup / google).
 * Returns { accessToken, refreshToken, role }.
 */
const createSession = async (user, req) => {
    const sid = crypto.randomBytes(16).toString("hex");
    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user, sid);
    const now = new Date();

    // Drop expired sessions, then add the new one (keeping only the latest MAX_SESSIONS).
    await UserModel.updateOne({ _id: user._id }, {
        $pull: { sessions: { expiresAt: { $lte: now } } },
        $unset: { refreshToken: 1 }
    });
    await UserModel.updateOne({ _id: user._id }, {
        $push: {
            sessions: {
                $each: [{
                    sid,
                    hash: hashToken(refreshToken),
                    prevHash: '',
                    rotatedAt: now,
                    expiresAt: new Date(now.getTime() + REFRESH_MS),
                    userAgent: String(req?.headers?.["user-agent"] || "").slice(0, 300),
                    createdAt: now
                }],
                $slice: -MAX_SESSIONS
            }
        },
        $set: { lastLoginAt: now }
    });

    return { accessToken, refreshToken, role: normalizeRole(user.role) };
};

/**
 * Rotates the refresh token of an existing session.
 * Returns { accessToken, refreshToken? } or null when the token is invalid/reused.
 * refreshToken is omitted when the request fell inside the concurrent-refresh grace window.
 */
const rotateSession = async (user, sid, incomingToken) => {
    const incomingHash = hashToken(incomingToken);
    const newRefreshToken = signRefreshToken(user, sid);
    const now = new Date();

    const result = await UserModel.updateOne(
        { _id: user._id, sessions: { $elemMatch: { sid, hash: incomingHash } } },
        {
            $set: {
                "sessions.$.hash": hashToken(newRefreshToken),
                "sessions.$.prevHash": incomingHash,
                "sessions.$.rotatedAt": now,
                "sessions.$.expiresAt": new Date(now.getTime() + REFRESH_MS)
            }
        }
    );

    if (result.modifiedCount === 1) {
        return { accessToken: signAccessToken(user), refreshToken: newRefreshToken };
    }

    // Concurrent refresh from another tab: accept the previous token for a short window.
    const graceMatch = await UserModel.exists({
        _id: user._id,
        sessions: {
            $elemMatch: {
                sid,
                prevHash: incomingHash,
                rotatedAt: { $gte: new Date(now.getTime() - ROTATION_GRACE_MS) }
            }
        }
    });
    if (graceMatch) {
        return { accessToken: signAccessToken(user) };
    }

    return null;
};

const removeSession = (userId, sid) =>
    UserModel.updateOne({ _id: userId }, { $pull: { sessions: { sid } }, $unset: { refreshToken: 1 } });

/** Logs out every device and invalidates every outstanding access token. */
const revokeAllSessions = (userId) =>
    UserModel.updateOne({ _id: userId }, { $set: { sessions: [] }, $unset: { refreshToken: 1 }, $inc: { tokenVersion: 1 } });

const setAuthCookies = (res, { accessToken, refreshToken }) => {
    if (accessToken) res.cookie("accessToken", accessToken, accessCookieOptions);
    if (refreshToken) res.cookie("refreshToken", refreshToken, refreshCookieOptions);
    return res;
};

const clearAuthCookies = (res) => {
    const { maxAge: _a, ...accessClear } = accessCookieOptions;
    const { maxAge: _r, ...refreshClear } = refreshCookieOptions;
    res.clearCookie("accessToken", accessClear);
    res.clearCookie("refreshToken", refreshClear);
    // Legacy cookie set on path "/" by older versions.
    res.clearCookie("refreshToken", { ...refreshClear, path: "/" });
    return res;
};

/** Public-safe representation of a user (never includes password / tokens / sessions). */
const toSafeUser = (u) => {
    if (!u) return null;
    const role = normalizeRole(u.role);
    const addresses = Array.isArray(u.addresses) ? u.addresses.map(a => ({
        _id: a._id,
        label: a.label,
        houseNo: a.houseNo,
        landmark: a.landmark,
        formattedAddress: a.formattedAddress,
        area: a.area,
        city: a.city,
        state: a.state,
        pincode: a.pincode,
        lat: a.lat,
        lng: a.lng,
        isDefault: a.isDefault
    })) : [];
    return {
        _id: u._id,
        email: u.email || '',
        name: u.name,
        role,
        phone: u.phone || '',
        phoneVerified: Boolean(u.phoneVerified),
        city: u.city || '',
        address: u.address || '',
        picture: u.picture || '',
        authProvider: u.authProvider || 'local',
        hasPassword: u.hasPassword !== false,
        addresses,
        membershipStatus: u.membershipStatus === 'Active' && u.membershipEndDate && new Date(u.membershipEndDate) < new Date() ? 'Expired' : (u.membershipStatus || 'None'),
        membershipEndDate: u.membershipEndDate || null,
        // Partner kitchen logins: which kitchen they belong to (name only when populated)
        kitchen: role === 'kitchen' && u.kitchen
            ? { _id: String(u.kitchen._id || u.kitchen), name: u.kitchen.name || '' }
            : null,
        // Delivery partner logins: vehicle + on-duty switch
        rider: role === 'delivery' ? {
            vehicleType: u.rider?.vehicleType || 'bike',
            vehicleNumber: u.rider?.vehicleNumber || '',
            isOnline: Boolean(u.rider?.isOnline)
        } : null,
        createdAt: u.createdAt,
        profileComplete: Boolean(u.phone && (u.address || addresses.length > 0))
    };
};

module.exports = {
    JWT_ALGORITHM,
    normalizeRole,
    hashToken,
    signAccessToken,
    verifyAccessToken,
    verifyRefreshToken,
    createSession,
    rotateSession,
    removeSession,
    revokeAllSessions,
    setAuthCookies,
    clearAuthCookies,
    accessCookieOptions,
    refreshCookieOptions,
    toSafeUser
};
