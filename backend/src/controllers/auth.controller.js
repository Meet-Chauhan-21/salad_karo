const bcrypt = require("bcrypt");
const { OAuth2Client } = require("google-auth-library");
const UserModel = require("../models/user.model");
const {
    normalizeRole,
    verifyRefreshToken,
    createSession,
    rotateSession,
    removeSession,
    revokeAllSessions,
    setAuthCookies,
    clearAuthCookies,
    toSafeUser
} = require("../utils/token.utils");
const {
    str,
    normalizeEmail,
    isValidEmail,
    normalizePhone,
    isValidPhone,
    validatePassword,
    toNumberOrNull,
    isObjectId
} = require("../utils/validate.utils");

const BCRYPT_ROUNDS = 12;
const MAX_FAILED_LOGINS = 8;
const LOCK_MINUTES = 15;

// GOOGLE_CLIENT_ID from the environment (comma separated if you have several, e.g. "new-id,old-id" while switching).
// It must be the same id the frontend uses (VITE_GOOGLE_CLIENT_ID).
const GOOGLE_CLIENT_IDS = (process.env.GOOGLE_CLIENT_ID || "")
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);

const googleClient = new OAuth2Client(GOOGLE_CLIENT_IDS[0]);

// Pre-fetch Google's signing certs at boot so the first Google login is fast.
if (GOOGLE_CLIENT_IDS.length) googleClient.getFederatedSignonCertsAsync().catch(() => { /* retried lazily on first login */ });

// A real bcrypt hash used to keep login timing constant when the email does not exist.
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", 10);

const accountStateError = (user) => {
    if (!user || user.isDeleted) return { status: 401, message: "Account not found or deleted" };
    if (user.isBlocked) return { status: 403, message: "Your account has been blocked. Please contact support." };
    if (user.isActive === false) return { status: 403, message: "Your account is deactivated. Please contact support." };
    return null;
};

const sendSession = async (req, res, user, status = 200, message = "Login successful", extra = {}) => {
    const tokens = await createSession(user, req);
    setAuthCookies(res, tokens);
    const fresh = await UserModel.findById(user._id).populate('kitchen', 'name');
    return res.status(status).json({ success: true, message, user: toSafeUser(fresh), ...extra });
};

/* ------------------------------------------------------------------ */
/*  Email / password                                                   */
/* ------------------------------------------------------------------ */

const signup = async (req, res) => {
    try {
        const name = str(req.body?.name, 80);
        const email = normalizeEmail(req.body?.email);
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        const phone = normalizePhone(req.body?.phone);
        const city = str(req.body?.city, 80);
        const address = str(req.body?.address, 400);

        if (!name || name.length < 2) return res.status(400).json({ message: "Please enter your full name", success: false });
        if (!isValidEmail(email)) return res.status(400).json({ message: "Please enter a valid email", success: false });
        const pwError = validatePassword(password);
        if (pwError) return res.status(400).json({ message: pwError, success: false });
        if (phone && !isValidPhone(phone)) return res.status(400).json({ message: "Please enter a valid 10-digit mobile number", success: false });

        const existing = await UserModel.findOne({ email });
        if (existing) {
            return res.status(409).json({ message: "An account with this email already exists. Please login.", success: false });
        }

        const user = await UserModel.create({
            name,
            email,
            phone,
            city,
            address,
            password: await bcrypt.hash(password, BCRYPT_ROUNDS),
            authProvider: "local",
            hasPassword: true,
            role: "user"
        });

        return sendSession(req, res, user, 201, "Registration successful");
    } catch (err) {
        if (err?.code === 11000) {
            return res.status(409).json({ message: "An account with this email already exists. Please login.", success: false });
        }
        console.error("Signup error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

const login = async (req, res) => {
    try {
        const email = normalizeEmail(req.body?.email);
        const password = typeof req.body?.password === "string" ? req.body.password : "";

        if (!email || !password) {
            return res.status(400).json({ message: "Email and password are required", success: false });
        }

        const user = await UserModel.findOne({ email }).select("+password +failedLogins +lockUntil");

        // Locked after too many wrong passwords (checked before bcrypt so guessing stops completely)
        if (user?.lockUntil && user.lockUntil > new Date()) {
            const mins = Math.max(1, Math.ceil((user.lockUntil - Date.now()) / 60000));
            return res.status(429).json({ message: `Too many wrong passwords. Try again in ${mins} minute${mins > 1 ? 's' : ''}.`, success: false, code: "LOCKED" });
        }

        // Always run bcrypt so response time doesn't reveal whether the email exists.
        const hash = user?.password && user.password.startsWith("$2") ? user.password : DUMMY_HASH;
        const isPassEqual = await bcrypt.compare(password, hash);

        if (!user || user.isDeleted || !isPassEqual || hash === DUMMY_HASH) {
            if (user && !user.isDeleted && hash === DUMMY_HASH) {
                return res.status(401).json({ message: "This account uses Google Sign-In. Please continue with Google.", success: false });
            }
            if (user && !user.isDeleted) {
                const failed = (user.failedLogins || 0) + 1;
                const lock = failed >= MAX_FAILED_LOGINS;
                await UserModel.updateOne({ _id: user._id }, lock
                    ? { $set: { failedLogins: 0, lockUntil: new Date(Date.now() + LOCK_MINUTES * 60 * 1000) } }
                    : { $set: { failedLogins: failed } });
                if (lock) {
                    console.warn(`[auth] account locked for ${LOCK_MINUTES} min after ${MAX_FAILED_LOGINS} failed logins: ${user._id}`);
                    return res.status(429).json({ message: `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes.`, success: false, code: "LOCKED" });
                }
            }
            return res.status(401).json({ message: "Invalid email or password", success: false });
        }

        const stateErr = accountStateError(user);
        if (stateErr) return res.status(stateErr.status).json({ message: stateErr.message, success: false });

        if (user.failedLogins || user.lockUntil) await UserModel.updateOne({ _id: user._id }, { $set: { failedLogins: 0, lockUntil: null } });
        return sendSession(req, res, user);
    } catch (err) {
        console.error("Login error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

/* ------------------------------------------------------------------ */
/*  Google Sign-In (single round trip)                                 */
/* ------------------------------------------------------------------ */

const googleLogin = async (req, res) => {
    try {
        if (!GOOGLE_CLIENT_IDS.length) {
            return res.status(503).json({ message: "Google sign-in is not set up yet. Please use email and password.", success: false });
        }
        const idToken = str(req.body?.credential || req.body?.token, 4096);
        if (!idToken) {
            return res.status(400).json({ message: "Google credential is required", success: false });
        }

        let payload;
        try {
            const ticket = await googleClient.verifyIdToken({ idToken, audience: GOOGLE_CLIENT_IDS });
            payload = ticket.getPayload();
        } catch (e) {
            return res.status(401).json({ message: "Google sign-in failed. Please try again.", success: false });
        }

        if (!payload?.email || payload.email_verified === false) {
            return res.status(401).json({ message: "Your Google email is not verified", success: false });
        }

        const email = normalizeEmail(payload.email);
        let user = await UserModel.findOne({ email });
        let isNewUser = false;

        let passwordRemoved = false;
        if (user) {
            const stateErr = accountStateError(user);
            if (stateErr) return res.status(stateErr.status).json({ message: stateErr.message, success: false });

            const update = { emailVerified: true };
            if (!user.picture && payload.picture) update.picture = payload.picture;
            // Someone may have signed up earlier with this (unverified) email and a password they know.
            // Now that Google proves the real owner is here, that password and its sessions are dropped.
            // Staff logins are created by the owner, so they are left alone.
            if (!user.emailVerified && user.authProvider !== 'google' && user.hasPassword !== false && normalizeRole(user.role) === 'user') {
                await UserModel.updateOne({ _id: user._id }, {
                    $set: { ...update, hasPassword: false, authProvider: 'google', sessions: [] },
                    $unset: { password: 1 },
                    $inc: { tokenVersion: 1 }
                });
                user = await UserModel.findById(user._id);
                passwordRemoved = true;
            } else {
                await UserModel.updateOne({ _id: user._id }, { $set: update });
            }
        } else {
            try {
                user = await UserModel.create({
                    name: str(payload.name, 80) || email.split("@")[0],
                    email,
                    picture: payload.picture || "",
                    authProvider: "google",
                    hasPassword: false,
                    emailVerified: true,
                    role: "user"
                });
                isNewUser = true;
            } catch (e) {
                // Two parallel sign-ins for the same new email: the other one won the race.
                if (e?.code === 11000) {
                    user = await UserModel.findOne({ email });
                } else {
                    throw e;
                }
            }
        }

        return sendSession(req, res, user, isNewUser ? 201 : 200,
            isNewUser ? "Welcome to Salad Karo!" : passwordRemoved ? "Signed in with Google. For your security, set a new password from Account if you also want to log in with email." : "Login successful",
            { isNewUser, passwordRemoved });
    } catch (err) {
        console.error("Google Auth Error:", err);
        res.status(500).json({ message: "Google sign-in failed", success: false });
    }
};

/* ------------------------------------------------------------------ */
/*  Session                                                            */
/* ------------------------------------------------------------------ */

const refreshAccessToken = async (req, res) => {
    const fail = (message = "Session expired. Please login again.") => {
        clearAuthCookies(res);
        return res.status(401).json({ message, code: "REFRESH_FAILED", success: false });
    };

    try {
        const incoming = req.cookies?.refreshToken;
        if (!incoming) return fail("Please login to continue");

        let decoded;
        try {
            decoded = verifyRefreshToken(incoming);
        } catch {
            return fail();
        }

        const user = await UserModel.findById(decoded._id);
        if (!user || accountStateError(user)) return fail();
        if ((decoded.tv || 0) !== (user.tokenVersion || 0)) return fail("Session revoked. Please login again.");
        if (!decoded.sid) return fail(); // legacy token without a session id

        const rotated = await rotateSession(user, decoded.sid, incoming);
        if (!rotated) return fail();

        setAuthCookies(res, rotated);
        if (user.kitchen) await user.populate('kitchen', 'name');
        return res.status(200).json({ success: true, message: "Session refreshed", user: toSafeUser(user) });
    } catch (err) {
        console.error("Refresh error:", err);
        return fail();
    }
};

const logout = async (req, res) => {
    try {
        const incoming = req.cookies?.refreshToken;
        if (incoming) {
            try {
                const decoded = verifyRefreshToken(incoming);
                if (decoded?._id && decoded.sid) await removeSession(decoded._id, decoded.sid);
            } catch { /* expired token: nothing to revoke */ }
        }
    } catch (err) {
        console.error("Logout error:", err);
    }
    clearAuthCookies(res);
    return res.status(200).json({ message: "Logged out successfully", success: true });
};

const logoutAllDevices = async (req, res) => {
    try {
        await revokeAllSessions(req.user._id);
        clearAuthCookies(res);
        res.status(200).json({ success: true, message: "Logged out from all devices" });
    } catch (err) {
        console.error("Logout all error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

const getMe = async (req, res) => {
    if (req.dbUser.kitchen) await req.dbUser.populate('kitchen', 'name');
    res.status(200).json({ success: true, user: toSafeUser(req.dbUser) });
};

/* ------------------------------------------------------------------ */
/*  Profile                                                            */
/* ------------------------------------------------------------------ */

const updateProfile = async (req, res) => {
    try {
        const user = req.dbUser;
        const { name, phone, city, address } = req.body || {};

        if (name !== undefined) {
            const v = str(name, 80);
            if (v.length < 2) return res.status(400).json({ message: "Please enter your full name", success: false });
            user.name = v;
        }
        if (phone !== undefined) {
            const v = normalizePhone(phone);
            if (v && !isValidPhone(v)) return res.status(400).json({ message: "Please enter a valid 10-digit mobile number", success: false });
            user.phone = v;
        }
        if (city !== undefined) user.city = str(city, 80);
        if (address !== undefined) user.address = str(address, 400);

        await user.save();
        res.status(200).json({ message: "Profile updated successfully", success: true, user: toSafeUser(user) });
    } catch (err) {
        console.error("Update profile error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

/**
 * Change (or set, for Google accounts) the password. Logs out all OTHER devices.
 */
const changePassword = async (req, res) => {
    try {
        const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
        const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

        const pwError = validatePassword(newPassword);
        if (pwError) return res.status(400).json({ message: pwError, success: false });

        const user = await UserModel.findById(req.user._id).select("+password");
        const needsCurrent = user.hasPassword !== false && user.password && user.password.startsWith("$2");
        if (needsCurrent) {
            const ok = await bcrypt.compare(currentPassword, user.password);
            if (!ok) return res.status(400).json({ message: "Current password is incorrect", success: false });
            if (await bcrypt.compare(newPassword, user.password)) {
                return res.status(400).json({ message: "New password must be different from the current one", success: false });
            }
        }

        user.password = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
        user.hasPassword = true;
        await user.save();

        await revokeAllSessions(user._id);
        const fresh = await UserModel.findById(user._id);
        return sendSession(req, res, fresh, 200, "Password updated. Other devices have been logged out.");
    } catch (err) {
        console.error("Change password error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

/* ------------------------------------------------------------------ */
/*  Saved addresses (with exact GPS location)                          */
/* ------------------------------------------------------------------ */

const parseAddressInput = (body = {}) => {
    const lat = toNumberOrNull(body.lat);
    const lng = toNumberOrNull(body.lng);
    const formattedAddress = str(body.formattedAddress, 400);
    const label = ["Home", "Work", "Other"].includes(body.label) ? body.label : "Home";

    if (!formattedAddress) return { error: "Address is required" };
    if (lat !== null && (lat < -90 || lat > 90)) return { error: "Invalid latitude" };
    if (lng !== null && (lng < -180 || lng > 180)) return { error: "Invalid longitude" };

    return {
        value: {
            label,
            houseNo: str(body.houseNo, 120),
            landmark: str(body.landmark, 160),
            formattedAddress,
            area: str(body.area, 160),
            city: str(body.city, 80),
            state: str(body.state, 80),
            pincode: str(body.pincode, 12),
            lat: lat ?? undefined,
            lng: lng ?? undefined,
            isDefault: Boolean(body.isDefault)
        }
    };
};

const syncLegacyAddress = (user, addr) => {
    if (!addr) return;
    user.address = [addr.houseNo, addr.formattedAddress].filter(Boolean).join(", ");
    if (addr.city) user.city = addr.city;
};

const listAddresses = async (req, res) => {
    res.status(200).json({ success: true, addresses: toSafeUser(req.dbUser).addresses });
};

const addAddress = async (req, res) => {
    try {
        const parsed = parseAddressInput(req.body);
        if (parsed.error) return res.status(400).json({ message: parsed.error, success: false });

        const user = req.dbUser;
        if (user.addresses.length >= 10) {
            return res.status(400).json({ message: "You can save up to 10 addresses", success: false });
        }

        const makeDefault = parsed.value.isDefault || user.addresses.length === 0;
        if (makeDefault) user.addresses.forEach(a => { a.isDefault = false; });
        user.addresses.push({ ...parsed.value, isDefault: makeDefault });
        const added = user.addresses[user.addresses.length - 1];
        if (makeDefault) syncLegacyAddress(user, added);

        await user.save();
        res.status(201).json({ success: true, message: "Address saved", address: toSafeUser(user).addresses.find(a => String(a._id) === String(added._id)), user: toSafeUser(user) });
    } catch (err) {
        console.error("Add address error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

const updateAddress = async (req, res) => {
    try {
        const { addressId } = req.params;
        if (!isObjectId(addressId)) return res.status(400).json({ message: "Invalid address id", success: false });

        const user = req.dbUser;
        const addr = user.addresses.id(addressId);
        if (!addr) return res.status(404).json({ message: "Address not found", success: false });

        const parsed = parseAddressInput({ ...addr.toObject(), ...req.body });
        if (parsed.error) return res.status(400).json({ message: parsed.error, success: false });

        if (parsed.value.isDefault) user.addresses.forEach(a => { a.isDefault = false; });
        Object.assign(addr, parsed.value);
        if (addr.isDefault) syncLegacyAddress(user, addr);

        await user.save();
        res.status(200).json({ success: true, message: "Address updated", user: toSafeUser(user) });
    } catch (err) {
        console.error("Update address error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

const deleteAddress = async (req, res) => {
    try {
        const { addressId } = req.params;
        if (!isObjectId(addressId)) return res.status(400).json({ message: "Invalid address id", success: false });

        const user = req.dbUser;
        const addr = user.addresses.id(addressId);
        if (!addr) return res.status(404).json({ message: "Address not found", success: false });

        const wasDefault = addr.isDefault;
        addr.deleteOne();
        if (wasDefault && user.addresses.length > 0) {
            user.addresses[0].isDefault = true;
            syncLegacyAddress(user, user.addresses[0]);
        }

        await user.save();
        res.status(200).json({ success: true, message: "Address removed", user: toSafeUser(user) });
    } catch (err) {
        console.error("Delete address error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

/** Old two-step Google flow. Removed because it allowed logging in without a verified token. */
const googleRegisterRemoved = (req, res) =>
    res.status(410).json({ success: false, message: "This endpoint was removed. Use /api/auth/google." });

module.exports = {
    signup,
    login,
    logout,
    logoutAllDevices,
    refreshAccessToken,
    googleLogin,
    googleRegisterRemoved,
    getMe,
    updateProfile,
    changePassword,
    listAddresses,
    addAddress,
    updateAddress,
    deleteAddress
};
