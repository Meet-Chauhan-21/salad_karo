const bcrypt = require("bcrypt");
const UserModel = require("../models/user.model");
const KitchenModel = require("../models/kitchen.model");
const { createSession, revokeAllSessions, setAuthCookies, toSafeUser, normalizeRole } = require("../utils/token.utils");
const {
    str,
    normalizeEmail,
    isValidEmail,
    normalizePhone,
    isValidPhone,
    validatePassword,
    isObjectId
} = require("../utils/validate.utils");

/**
 * Staff accounts = everyone who can open the admin panel:
 *   super_admin (platform owner) · admin (store manager) · kitchen (partner kitchen login) · delivery (rider)
 * Owner / managers log in with email + password. Kitchen partners and riders can log in with
 * their mobile number (OTP), an email + password, or both.
 */
const BCRYPT_ROUNDS = 12;
const STAFF_ROLES = ['kitchen', 'delivery', 'admin', 'super_admin', 'super admin'];
const ASSIGNABLE_ROLES = ['kitchen', 'delivery', 'admin', 'super_admin'];
const ROLE_NAME = { super_admin: 'Super Admin', admin: 'Admin', kitchen: 'Kitchen partner', delivery: 'Delivery partner' };
const VEHICLES = ['bike', 'scooter', 'cycle', 'ev', 'other'];
/** Roles that may log in with only a mobile number (OTP). */
const PHONE_LOGIN_ROLES = ['kitchen', 'delivery'];

/** Rider vehicle fields from the request body (only the ones sent). */
const readRiderFields = (b = {}, current = {}) => ({
    vehicleType: VEHICLES.includes(b.vehicleType) ? b.vehicleType : (current.vehicleType || 'bike'),
    vehicleNumber: b.vehicleNumber !== undefined ? str(b.vehicleNumber, 20).toUpperCase() : (current.vehicleNumber || ''),
    isOnline: Boolean(current.isOnline),
    onlineSince: current.onlineSince,
    lat: current.lat,
    lng: current.lng,
    locationAt: current.locationAt
});

/** A verified number can belong to one account only. Returns an error message or null. */
const phoneTakenMessage = async (phone, excludeId) => {
    if (!phone) return null;
    const taken = await UserModel.findOne({ phone, phoneVerified: true, isDeleted: { $ne: true }, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).select('role name').lean();
    if (!taken) return null;
    return normalizeRole(taken.role) === 'user'
        ? "This mobile number already belongs to a customer account. Use a different number."
        : `This mobile number is already used by ${taken.name || 'another team member'}.`;
};

const staffView = (u) => ({
    _id: u._id,
    id: u._id,
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    city: u.city || '',
    address: u.address || '',
    picture: u.picture || '',
    phoneVerified: Boolean(u.phoneVerified),
    role: normalizeRole(u.role),
    kitchen: u.kitchen ? { _id: String(u.kitchen._id || u.kitchen), name: u.kitchen.name || '' } : null,
    rider: normalizeRole(u.role) === 'delivery' ? {
        vehicleType: u.rider?.vehicleType || 'bike',
        vehicleNumber: u.rider?.vehicleNumber || '',
        isOnline: Boolean(u.rider?.isOnline),
        locationAt: u.rider?.locationAt || null
    } : null,
    isBlocked: Boolean(u.isBlocked),
    isActive: u.isActive !== false,
    hasPassword: u.hasPassword !== false,
    lastLoginAt: u.lastLoginAt || null,
    createdAt: u.createdAt
});

const countActiveSuperAdmins = (excludeId) => UserModel.countDocuments({
    role: { $in: ['super_admin', 'super admin'] },
    isDeleted: { $ne: true },
    isBlocked: { $ne: true },
    ...(excludeId ? { _id: { $ne: excludeId } } : {})
});

const parseRole = (value) => {
    const r = normalizeRole(value);
    return ASSIGNABLE_ROLES.includes(r) ? r : null;
};

/** Validates a kitchen id for a kitchen login. Returns the kitchen or sends a 400. */
const loadKitchenForRole = async (kitchenId, res) => {
    if (!isObjectId(kitchenId)) {
        res.status(400).json({ message: "Choose the kitchen this login belongs to", success: false });
        return null;
    }
    const kitchen = await KitchenModel.findById(kitchenId).select('name isActive');
    if (!kitchen) {
        res.status(404).json({ message: "Kitchen not found", success: false });
        return null;
    }
    return kitchen;
};

/* ================================================================== */
/*  OWN PROFILE & CREDENTIALS (every staff role)                       */
/* ================================================================== */

const getAdminProfile = async (req, res) => {
    if (req.dbUser.kitchen) await req.dbUser.populate('kitchen', 'name');
    res.status(200).json({ success: true, admin: staffView(req.dbUser) });
};

const updateAdminProfile = async (req, res) => {
    try {
        const admin = req.dbUser;
        const { name, phone, city, address } = req.body || {};

        if (name !== undefined) {
            const v = str(name, 80);
            if (v.length < 2) return res.status(400).json({ message: "Name must be at least 2 characters", success: false });
            admin.name = v;
        }
        if (phone !== undefined) {
            const v = normalizePhone(phone);
            if (v && !isValidPhone(v)) return res.status(400).json({ message: "Enter a valid 10-digit mobile number", success: false });
            admin.phone = v;
        }
        if (city !== undefined) admin.city = str(city, 80);
        if (address !== undefined) admin.address = str(address, 400);

        await admin.save();
        if (admin.kitchen) await admin.populate('kitchen', 'name');
        res.status(200).json({ success: true, message: "Profile updated successfully", admin: staffView(admin) });
    } catch (error) {
        console.error("Update admin profile error:", error);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

/**
 * Change own login email and/or password. Requires the current password.
 * All other sessions are revoked; the current device gets a fresh session.
 */
const updateAdminCredentials = async (req, res) => {
    try {
        const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
        const newEmailRaw = req.body?.newEmail;
        const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

        const admin = await UserModel.findById(req.user._id).select("+password");
        const hasRealPassword = admin.password && admin.password.startsWith("$2");

        if (hasRealPassword) {
            if (!currentPassword) return res.status(400).json({ message: "Current password is required", success: false });
            const ok = await bcrypt.compare(currentPassword, admin.password);
            if (!ok) return res.status(400).json({ message: "Current password is incorrect", success: false });
        }

        let changed = false;

        if (newEmailRaw !== undefined && newEmailRaw !== null && String(newEmailRaw).trim() !== "") {
            const newEmail = normalizeEmail(newEmailRaw);
            if (!isValidEmail(newEmail)) return res.status(400).json({ message: "Enter a valid email address", success: false });
            if (newEmail !== admin.email) {
                const inUse = await UserModel.exists({ email: newEmail, _id: { $ne: admin._id } });
                if (inUse) return res.status(409).json({ message: "This email is already used by another account", success: false });
                admin.email = newEmail;
                changed = true;
            }
        }

        if (newPassword) {
            const pwError = validatePassword(newPassword);
            if (pwError) return res.status(400).json({ message: pwError, success: false });
            if (hasRealPassword && await bcrypt.compare(newPassword, admin.password)) {
                return res.status(400).json({ message: "New password must be different from the current one", success: false });
            }
            admin.password = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
            admin.hasPassword = true;
            changed = true;
        }

        if (!changed) return res.status(400).json({ message: "Nothing to update", success: false });

        await admin.save();
        await revokeAllSessions(admin._id);

        const fresh = await UserModel.findById(admin._id).populate('kitchen', 'name');
        const tokens = await createSession(fresh, req);
        setAuthCookies(res, tokens);

        res.status(200).json({
            success: true,
            message: "Login credentials updated. You were logged out from other devices.",
            admin: staffView(fresh),
            user: toSafeUser(fresh)
        });
    } catch (error) {
        console.error("Update admin credentials error:", error);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

/* ================================================================== */
/*  TEAM MANAGEMENT (Super Admin only)                                 */
/* ================================================================== */

const createAdmin = async (req, res) => {
    try {
        const name = str(req.body?.name, 80);
        const email = normalizeEmail(req.body?.email);
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        const phone = normalizePhone(req.body?.phone);
        const role = parseRole(req.body?.role) || 'admin';
        const phoneLogin = PHONE_LOGIN_ROLES.includes(role);

        if (name.length < 2) return res.status(400).json({ message: "Name is required", success: false });
        if (phone && !isValidPhone(phone)) return res.status(400).json({ message: "Enter a valid 10-digit mobile number", success: false });
        if (email && !isValidEmail(email)) return res.status(400).json({ message: "Enter a valid email address", success: false });
        if (!phoneLogin && !email) return res.status(400).json({ message: "Enter a valid email address", success: false });
        if (phoneLogin && !email && !phone) {
            return res.status(400).json({ message: "Add a mobile number (they log in with an OTP) or an email + password", success: false });
        }
        if (email) {
            const pwError = validatePassword(password);
            if (pwError) return res.status(400).json({ message: pwError, success: false });
        }

        let kitchen = null;
        if (role === 'kitchen') {
            kitchen = await loadKitchenForRole(req.body?.kitchenId, res);
            if (!kitchen) return;
        }

        const existing = email ? await UserModel.findOne({ email }) : null;
        if (existing && !existing.isDeleted) {
            if (normalizeRole(existing.role) === 'user') {
                return res.status(409).json({ message: "A customer account already uses this email. Use a different email.", success: false });
            }
            return res.status(409).json({ message: "A team member with this email already exists", success: false });
        }
        const phoneErr = await phoneTakenMessage(phone, existing?._id);
        if (phoneErr) return res.status(409).json({ message: phoneErr, success: false });

        const fields = {
            name, phone, role,
            phoneVerified: Boolean(phone),
            kitchen: kitchen ? kitchen._id : null,
            hasPassword: Boolean(email),
            authProvider: email ? 'local' : 'phone',
            rider: role === 'delivery' ? readRiderFields(req.body) : undefined
        };
        if (email) fields.password = await bcrypt.hash(password, BCRYPT_ROUNDS);
        let admin;

        try {
            if (existing && existing.isDeleted) {
                existing.set({ ...fields, isDeleted: false, isBlocked: false, isActive: true });
                existing.tokenVersion = (existing.tokenVersion || 0) + 1;
                admin = await existing.save();
            } else {
                admin = await UserModel.create(email ? { email, ...fields } : fields);
            }
        } catch (e) {
            if (e?.code === 11000) return res.status(409).json({ message: "This email or mobile number is already used by another account", success: false });
            throw e;
        }

        await admin.populate('kitchen', 'name');
        res.status(201).json({ success: true, message: `${ROLE_NAME[role]} login created`, admin: staffView(admin) });
    } catch (error) {
        console.error("Create admin error:", error);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

const getAdmins = async (req, res) => {
    try {
        const admins = await UserModel.find({ role: { $in: STAFF_ROLES }, isDeleted: { $ne: true } })
            .populate('kitchen', 'name')
            .sort({ createdAt: -1, _id: -1 });
        res.status(200).json({ success: true, message: "Team fetched successfully", admins: admins.map(staffView) });
    } catch (error) {
        console.error("Fetch admins error:", error);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

const loadTargetAdmin = async (req, res) => {
    const { adminId } = req.params;
    if (!isObjectId(adminId)) {
        res.status(400).json({ message: "Invalid account ID", success: false });
        return null;
    }
    const target = await UserModel.findById(adminId);
    if (!target || target.isDeleted || !STAFF_ROLES.includes(target.role)) {
        res.status(404).json({ message: "Team member not found", success: false });
        return null;
    }
    return target;
};

const updateAdmin = async (req, res) => {
    try {
        const target = await loadTargetAdmin(req, res);
        if (!target) return;

        const isSelf = String(target._id) === String(req.user._id);
        const { name, email, phone, role, password, kitchenId } = req.body || {};
        let credentialsChanged = false;
        const roleAfter = role !== undefined ? parseRole(role) : normalizeRole(target.role);

        if (name !== undefined) {
            const v = str(name, 80);
            if (v.length < 2) return res.status(400).json({ message: "Name must be at least 2 characters", success: false });
            target.name = v;
        }
        if (phone !== undefined) {
            const v = normalizePhone(phone);
            if (v && !isValidPhone(v)) return res.status(400).json({ message: "Enter a valid 10-digit mobile number", success: false });
            if (v !== target.phone) {
                const phoneErr = await phoneTakenMessage(v, target._id);
                if (phoneErr) return res.status(409).json({ message: phoneErr, success: false });
                // The owner vouches for numbers they type for team logins (used for OTP login)
                target.phone = v;
                target.phoneVerified = Boolean(v);
                credentialsChanged = true;
            }
            if (!v && !target.email) return res.status(400).json({ message: "Keep a mobile number or add an email — otherwise they can't log in", success: false });
        }

        if (email !== undefined && String(email).trim() !== "") {
            if (isSelf) return res.status(400).json({ message: "Change your own email from My Profile → Login & Security", success: false });
            const v = normalizeEmail(email);
            if (!isValidEmail(v)) return res.status(400).json({ message: "Enter a valid email address", success: false });
            if (v !== target.email) {
                const inUse = await UserModel.exists({ email: v, _id: { $ne: target._id } });
                if (inUse) return res.status(409).json({ message: "This email is already in use by another account", success: false });
                target.email = v;
                credentialsChanged = true;
            }
        }

        const currentRole = normalizeRole(target.role);
        const newRole = role !== undefined ? parseRole(role) : currentRole;
        if (!newRole) return res.status(400).json({ message: "Invalid role", success: false });

        if (newRole !== currentRole) {
            if (isSelf) return res.status(400).json({ message: "You cannot change your own role", success: false });
            if (currentRole === 'super_admin' && await countActiveSuperAdmins(target._id) === 0) {
                return res.status(400).json({ message: "At least one active Super Admin is required", success: false });
            }
            target.role = newRole;
            credentialsChanged = true;
        }

        if (newRole === 'kitchen') {
            if (kitchenId !== undefined || !target.kitchen) {
                const kitchen = await loadKitchenForRole(kitchenId, res);
                if (!kitchen) return;
                if (String(target.kitchen || '') !== String(kitchen._id)) {
                    target.kitchen = kitchen._id;
                    credentialsChanged = true;
                }
            }
        } else if (target.kitchen) {
            target.kitchen = null;
        }

        if (roleAfter === 'delivery') {
            target.rider = readRiderFields(req.body, target.rider ? target.rider.toObject?.() || target.rider : {});
        } else if (target.rider) {
            target.rider = undefined;
        }

        if (typeof password === "string" && password.length > 0) {
            if (isSelf) return res.status(400).json({ message: "Change your own password from My Profile → Login & Security", success: false });
            const pwError = validatePassword(password);
            if (pwError) return res.status(400).json({ message: pwError, success: false });
            if (!target.email) return res.status(400).json({ message: "Add a login email before setting a password", success: false });
            target.password = await bcrypt.hash(password, BCRYPT_ROUNDS);
            target.hasPassword = true;
            credentialsChanged = true;
        }

        try {
            await target.save();
        } catch (e) {
            if (e?.code === 11000) return res.status(409).json({ message: "This email or mobile number is already used by another account", success: false });
            throw e;
        }
        if (credentialsChanged) await revokeAllSessions(target._id);

        const fresh = await UserModel.findById(target._id).populate('kitchen', 'name');
        res.status(200).json({
            success: true,
            message: credentialsChanged ? "Saved. They must log in again with the new details." : "Details updated",
            admin: staffView(fresh)
        });
    } catch (error) {
        console.error("Update admin error:", error);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

const toggleBlockAdmin = async (req, res) => {
    try {
        const target = await loadTargetAdmin(req, res);
        if (!target) return;

        if (String(target._id) === String(req.user._id)) {
            return res.status(400).json({ message: "You cannot block your own account", success: false });
        }

        const willBlock = !target.isBlocked;
        if (willBlock && normalizeRole(target.role) === 'super_admin' && await countActiveSuperAdmins(target._id) === 0) {
            return res.status(400).json({ message: "At least one active Super Admin is required", success: false });
        }

        target.isBlocked = willBlock;
        target.isActive = !willBlock;
        await target.save();
        if (willBlock) await revokeAllSessions(target._id);
        await target.populate('kitchen', 'name');

        res.status(200).json({
            success: true,
            message: willBlock ? "Access blocked. They have been logged out everywhere." : "Access restored.",
            isBlocked: target.isBlocked,
            admin: staffView(target)
        });
    } catch (error) {
        console.error("Toggle block admin error:", error);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

const deleteAdmin = async (req, res) => {
    try {
        const target = await loadTargetAdmin(req, res);
        if (!target) return;

        if (String(target._id) === String(req.user._id)) {
            return res.status(400).json({ message: "You cannot delete your own account", success: false });
        }
        if (normalizeRole(target.role) === 'super_admin' && await countActiveSuperAdmins(target._id) === 0) {
            return res.status(400).json({ message: "At least one active Super Admin is required", success: false });
        }

        target.isDeleted = true;
        target.isBlocked = true;
        target.isActive = false;
        await target.save();
        await revokeAllSessions(target._id);

        res.status(200).json({ success: true, message: "Account removed. They can no longer log in." });
    } catch (error) {
        console.error("Delete admin error:", error);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

/** Force logout a team member from every device (Super Admin). */
const forceLogoutAdmin = async (req, res) => {
    try {
        const target = await loadTargetAdmin(req, res);
        if (!target) return;
        await revokeAllSessions(target._id);
        res.status(200).json({ success: true, message: `${target.name} has been logged out from all devices` });
    } catch (error) {
        console.error("Force logout error:", error);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

module.exports = {
    STAFF_ROLES,
    staffView,
    getAdminProfile,
    updateAdminProfile,
    updateAdminCredentials,
    createAdmin,
    getAdmins,
    updateAdmin,
    toggleBlockAdmin,
    deleteAdmin,
    forceLogoutAdmin
};
