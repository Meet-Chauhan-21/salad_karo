const crypto = require("crypto");
const OtpModel = require("../models/otp.model");
const UserModel = require("../models/user.model");
const { sendOtpSms, isDevSms } = require("../services/sms.service");
const { toSafeUser } = require("../utils/token.utils");
const { str, normalizePhone, isValidPhone } = require("../utils/validate.utils");
const { sendSession, accountStateError } = require("./auth.controller");

/**
 * Phone number sign-in with a 6-digit OTP (Zomato / Swiggy style).
 *   POST /api/auth/otp/send    { phone }               → SMS with the code
 *   POST /api/auth/otp/verify  { phone, code, name? }  → logged in (account created on first login)
 * Logged-in customers can verify / change their number with purpose "link":
 *   POST /api/auth/phone/send  { phone }
 *   POST /api/auth/phone/verify { phone, code }
 */

const CODE_LENGTH = 6;
const CODE_TTL_MS = 5 * 60 * 1000;      // a code works for 5 minutes
const RESEND_MS = 30 * 1000;            // wait 30 s between SMS
const WINDOW_MS = 60 * 60 * 1000;       // …and at most MAX_SENDS SMS per number per hour
const MAX_SENDS = 5;
const MAX_ATTEMPTS = 5;                 // wrong codes before the OTP is burned
const DEFAULT_NAME = "Salad lover";

const otpSecret = () => process.env.OTP_SECRET || process.env.JWT_ACCESS_SECRET;
const hashCode = (phone, purpose, code) => crypto.createHmac("sha256", otpSecret()).update(`${purpose}:${phone}:${code}`).digest("hex");
const generateCode = () => String(crypto.randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");
const maskPhone = (p) => `+91 ${p.slice(0, 2)}xxxxx${p.slice(-3)}`;

const safeEqual = (a, b) => {
    const x = Buffer.from(String(a));
    const y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * Creates / refreshes the OTP for a number and sends the SMS.
 * Returns { ok, devOtp? } or { status, message, retryAfter? } on refusal.
 */
const issueOtp = async ({ phone, purpose, userId = null, ip = "" }) => {
    const now = Date.now();
    const existing = await OtpModel.findOne({ phone, purpose }).lean();
    const sameWindow = existing && now - new Date(existing.windowStart).getTime() < WINDOW_MS;

    if (sameWindow) {
        const sinceLast = now - new Date(existing.lastSentAt).getTime();
        if (sinceLast < RESEND_MS) {
            const wait = Math.ceil((RESEND_MS - sinceLast) / 1000);
            return { status: 429, message: `Please wait ${wait} seconds before requesting a new OTP`, retryAfter: wait };
        }
        if (existing.sends >= MAX_SENDS) {
            const mins = Math.ceil((new Date(existing.windowStart).getTime() + WINDOW_MS - now) / 60000);
            return { status: 429, message: `Too many OTP requests for this number. Try again in ${mins} minute${mins > 1 ? "s" : ""}.`, retryAfter: mins * 60 };
        }
    }

    const code = generateCode();
    const windowStart = sameWindow ? new Date(existing.windowStart) : new Date(now);
    const update = {
        codeHash: hashCode(phone, purpose, code),
        codeExpiresAt: new Date(now + CODE_TTL_MS),
        attempts: 0,
        sends: sameWindow ? existing.sends + 1 : 1,
        windowStart,
        lastSentAt: new Date(now),
        expiresAt: new Date(Math.max(windowStart.getTime() + WINDOW_MS, now + CODE_TTL_MS)),
        userId,
        ip: String(ip || "").slice(0, 64)
    };
    await OtpModel.updateOne({ phone, purpose }, { $set: update }, { upsert: true });

    try {
        const result = await sendOtpSms(phone, code);
        return { ok: true, devOtp: result.dev ? code : undefined };
    } catch (err) {
        // Don't charge a failed SMS against the customer's resend limit
        await OtpModel.updateOne({ phone, purpose }, { $set: { lastSentAt: new Date(0), codeExpiresAt: new Date(0) }, $inc: { sends: -1 } });
        if (err.code === "SMS_NOT_CONFIGURED") {
            return { status: 503, message: "Phone login is not available right now. Please continue with Google." };
        }
        console.error("[otp] SMS send failed:", err.message);
        return { status: 502, message: "Could not send the OTP. Please try again in a moment." };
    }
};

/** Checks a code. Burns it on success. Returns null when valid, otherwise { status, message }. */
const checkOtp = async ({ phone, purpose, code, userId = null }) => {
    const doc = await OtpModel.findOne({ phone, purpose });
    if (!doc || !doc.codeHash || doc.codeExpiresAt < new Date()) {
        return { status: 400, message: "This OTP has expired. Tap “Resend OTP” to get a new one.", code: "OTP_EXPIRED" };
    }
    if (userId && String(doc.userId || "") !== String(userId)) {
        return { status: 400, message: "This OTP was requested from another account. Request a new one.", code: "OTP_EXPIRED" };
    }
    if (doc.attempts >= MAX_ATTEMPTS) {
        return { status: 429, message: "Too many wrong attempts. Request a new OTP.", code: "OTP_LOCKED" };
    }
    if (!safeEqual(doc.codeHash, hashCode(phone, purpose, code))) {
        const attempts = doc.attempts + 1;
        await OtpModel.updateOne({ _id: doc._id }, { $set: { attempts } });
        const left = MAX_ATTEMPTS - attempts;
        return left > 0
            ? { status: 400, message: `Incorrect OTP. ${left} attempt${left > 1 ? "s" : ""} left.`, code: "OTP_WRONG" }
            : { status: 429, message: "Too many wrong attempts. Request a new OTP.", code: "OTP_LOCKED" };
    }
    // One-time: the code can't be used again (the resend window is kept)
    await OtpModel.updateOne({ _id: doc._id }, { $set: { codeHash: "", codeExpiresAt: new Date(0) } });
    return null;
};

const readPhone = (body) => {
    const phone = normalizePhone(body?.phone);
    return isValidPhone(phone) ? phone : null;
};

const readCode = (body) => {
    const code = str(String(body?.code ?? ""), 10).replace(/\D/g, "");
    return code.length === CODE_LENGTH ? code : null;
};

/* ------------------------------------------------------------------ */
/*  Login                                                              */
/* ------------------------------------------------------------------ */

const sendLoginOtp = async (req, res) => {
    try {
        const phone = readPhone(req.body);
        if (!phone) return res.status(400).json({ success: false, message: "Enter a valid 10-digit mobile number" });

        const r = await issueOtp({ phone, purpose: "login", ip: req.ip });
        if (!r.ok) {
            if (r.retryAfter) res.setHeader("Retry-After", String(r.retryAfter));
            return res.status(r.status).json({ success: false, message: r.message, retryAfter: r.retryAfter });
        }
        res.status(200).json({
            success: true,
            message: `OTP sent to ${maskPhone(phone)}`,
            expiresIn: CODE_TTL_MS / 1000,
            resendIn: RESEND_MS / 1000,
            ...(r.devOtp ? { devOtp: r.devOtp } : {})
        });
    } catch (err) {
        console.error("Send OTP error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const verifyLoginOtp = async (req, res) => {
    try {
        const phone = readPhone(req.body);
        const code = readCode(req.body);
        if (!phone) return res.status(400).json({ success: false, message: "Enter a valid 10-digit mobile number" });
        if (!code) return res.status(400).json({ success: false, message: `Enter the ${CODE_LENGTH}-digit OTP` });

        const bad = await checkOtp({ phone, purpose: "login", code });
        if (bad) return res.status(bad.status).json({ success: false, message: bad.message, code: bad.code });

        let user = await UserModel.findOne({ phone, phoneVerified: true, isDeleted: { $ne: true } });
        let isNewUser = false;

        if (user) {
            const stateErr = accountStateError(user);
            if (stateErr) return res.status(stateErr.status).json({ success: false, message: stateErr.message });
        } else {
            // A removed account may still hold this verified number; release it first.
            await UserModel.updateMany({ phone, phoneVerified: true, isDeleted: true }, { $set: { phoneVerified: false } });
            const name = str(req.body?.name, 80);
            try {
                user = await UserModel.create({
                    name: name.length >= 2 ? name : DEFAULT_NAME,
                    phone,
                    phoneVerified: true,
                    authProvider: "phone",
                    hasPassword: false,
                    role: "user"
                });
                isNewUser = true;
            } catch (e) {
                if (e?.code !== 11000) throw e;
                user = await UserModel.findOne({ phone, phoneVerified: true, isDeleted: { $ne: true } }); // parallel login won the race
                if (!user) throw e;
            }
        }

        return sendSession(req, res, user, isNewUser ? 201 : 200, isNewUser ? "Welcome to Salad Karo!" : "Login successful", {
            isNewUser,
            needsName: user.name === DEFAULT_NAME
        });
    } catch (err) {
        console.error("Verify OTP error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Verify / change the number of a logged-in account                  */
/* ------------------------------------------------------------------ */

const takenByOther = (phone, userId) => UserModel.exists({ phone, phoneVerified: true, isDeleted: { $ne: true }, _id: { $ne: userId } });

const sendLinkOtp = async (req, res) => {
    try {
        const phone = readPhone(req.body);
        if (!phone) return res.status(400).json({ success: false, message: "Enter a valid 10-digit mobile number" });
        if (req.dbUser.phoneVerified && req.dbUser.phone === phone) {
            return res.status(400).json({ success: false, message: "This number is already verified on your account" });
        }
        if (await takenByOther(phone, req.dbUser._id)) {
            return res.status(409).json({ success: false, message: "This number is already linked to another Salad Karo account" });
        }
        const r = await issueOtp({ phone, purpose: "link", userId: req.dbUser._id, ip: req.ip });
        if (!r.ok) return res.status(r.status).json({ success: false, message: r.message, retryAfter: r.retryAfter });
        res.status(200).json({
            success: true,
            message: `OTP sent to ${maskPhone(phone)}`,
            expiresIn: CODE_TTL_MS / 1000,
            resendIn: RESEND_MS / 1000,
            ...(r.devOtp ? { devOtp: r.devOtp } : {})
        });
    } catch (err) {
        console.error("Send link OTP error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const verifyLinkOtp = async (req, res) => {
    try {
        const phone = readPhone(req.body);
        const code = readCode(req.body);
        if (!phone || !code) return res.status(400).json({ success: false, message: "Enter the mobile number and the OTP" });

        const bad = await checkOtp({ phone, purpose: "link", code, userId: req.dbUser._id });
        if (bad) return res.status(bad.status).json({ success: false, message: bad.message, code: bad.code });
        if (await takenByOther(phone, req.dbUser._id)) {
            return res.status(409).json({ success: false, message: "This number is already linked to another Salad Karo account" });
        }

        const user = req.dbUser;
        user.phone = phone;
        user.phoneVerified = true;
        try {
            await user.save();
        } catch (e) {
            if (e?.code === 11000) return res.status(409).json({ success: false, message: "This number is already linked to another Salad Karo account" });
            throw e;
        }
        if (user.kitchen) await user.populate("kitchen", "name");
        res.status(200).json({ success: true, message: "Mobile number verified", user: toSafeUser(user) });
    } catch (err) {
        console.error("Verify link OTP error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

module.exports = { sendLoginOtp, verifyLoginOtp, sendLinkOtp, verifyLinkOtp, DEFAULT_NAME, isDevSms };
