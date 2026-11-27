/**
 * Small input validation helpers. All user input is coerced to the expected primitive type
 * so objects like { "$ne": null } can never reach a Mongo query.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[6-9]\d{9}$/; // Indian 10-digit mobile number

const str = (v, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");

const normalizeEmail = (v) => str(v, 254).toLowerCase();

const isValidEmail = (v) => EMAIL_RE.test(v);

const normalizePhone = (v) => {
    const digits = str(v, 20).replace(/\D/g, "");
    // allow +91 / 0 prefixes
    if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
    if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
    return digits;
};

const isValidPhone = (v) => PHONE_RE.test(v);

const validatePassword = (pw) => {
    if (typeof pw !== "string" || pw.length < 8) return "Password must be at least 8 characters";
    if (pw.length > 128) return "Password is too long";
    if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Password must contain letters and numbers";
    return null;
};

const toNumberOrNull = (v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};

const isObjectId = (v) => typeof v === "string" && /^[a-f\d]{24}$/i.test(v);

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

module.exports = {
    str,
    normalizeEmail,
    isValidEmail,
    normalizePhone,
    isValidPhone,
    validatePassword,
    toNumberOrNull,
    isObjectId,
    escapeRegex
};
