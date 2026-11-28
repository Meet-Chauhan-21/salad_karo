const UserModel = require("../models/user.model");
const { verifyAccessToken, normalizeRole } = require("../utils/token.utils");

const extractToken = (req) => {
    const header = req.headers.authorization;
    if (header && header.startsWith("Bearer ")) {
        return header.slice(7).trim();
    }
    return req.cookies?.accessToken || null;
};

/**
 * Ensures the request has a valid, non-revoked JWT access token and an active account.
 * Sets req.user = { _id, email, role } and req.dbUser = <mongoose doc>.
 */
const ensureAuthenticated = async (req, res, next) => {
    const token = extractToken(req);

    if (!token) {
        return res.status(401).json({ message: "Please login to continue", code: "NO_TOKEN", success: false });
    }

    let decoded;
    try {
        decoded = verifyAccessToken(token);
    } catch (err) {
        const expired = err?.name === "TokenExpiredError";
        return res.status(401).json({
            message: expired ? "Session expired" : "Invalid session",
            code: expired ? "TOKEN_EXPIRED" : "INVALID_TOKEN",
            success: false
        });
    }

    try {
        const dbUser = await UserModel.findById(decoded._id);

        if (!dbUser || dbUser.isDeleted) {
            return res.status(401).json({ message: "Account not found or deleted", code: "ACCOUNT_DELETED", success: false });
        }

        // Token was issued before a password/email change, block or forced logout.
        if ((decoded.tv || 0) !== (dbUser.tokenVersion || 0)) {
            return res.status(401).json({ message: "Session revoked. Please login again.", code: "TOKEN_REVOKED", success: false });
        }

        if (dbUser.isBlocked) {
            return res.status(403).json({ message: "Your account has been blocked. Please contact support.", code: "ACCOUNT_BLOCKED", success: false });
        }

        if (dbUser.isActive === false) {
            return res.status(403).json({ message: "Your account is deactivated. Please contact support.", code: "ACCOUNT_INACTIVE", success: false });
        }

        req.user = { _id: String(dbUser._id), email: dbUser.email, role: normalizeRole(dbUser.role) };
        req.dbUser = dbUser;
        next();
    } catch (err) {
        console.error("Auth middleware error:", err);
        return res.status(500).json({ message: "Internal server error", success: false });
    }
};

/** Role check uses the DATABASE role, never the role claim inside the token. */
const ROLE_LABEL = { super_admin: 'Super Admin', admin: 'Admin', kitchen: 'Kitchen partner', delivery: 'Delivery partner' };

const requireRoles = (...roles) => (req, res, next) => {
    ensureAuthenticated(req, res, () => {
        if (!roles.includes(req.user.role)) {
            const label = roles.length === 1 ? ROLE_LABEL[roles[0]] : (roles.includes('kitchen') || roles.includes('delivery')) ? 'Staff' : 'Admin';
            return res.status(403).json({ message: `Forbidden, ${label} access required`, code: "FORBIDDEN", success: false });
        }
        if (req.user.role === 'kitchen') {
            if (!req.dbUser.kitchen) {
                return res.status(403).json({ message: "Your login is not linked to a kitchen yet. Please contact the owner.", code: "NO_KITCHEN", success: false });
            }
            req.kitchenId = String(req.dbUser.kitchen);
        }
        next();
    });
};

/** Store managers + platform owner. */
const ensureAdmin = requireRoles('admin', 'super_admin');
/** Platform owner only. */
const ensureSuperAdmin = requireRoles('super_admin');
/** Partner kitchen logins only. */
const ensureKitchen = requireRoles('kitchen');
/** Anyone who works on orders: kitchens, managers and the owner. */
const ensureStaff = requireRoles('kitchen', 'admin', 'super_admin');
/** Delivery partner (rider) logins only. */
const ensureRider = requireRoles('delivery');
/** Everyone who can open the panel (own profile, password): staff + riders. */
const ensurePanel = requireRoles('kitchen', 'delivery', 'admin', 'super_admin');

module.exports = {
    ensureAuthenticated,
    ensureAdmin,
    ensureSuperAdmin,
    ensureKitchen,
    ensureStaff,
    ensureRider,
    ensurePanel,
    normalizeRole
};
