/**
 * URL helpers for anything an admin can type into the storefront (images, banner links, social links).
 */

/** Images must be HTTPS (Cloudinary or another CDN). Local http is allowed only for development. */
const isSafeImageUrl = (u) => typeof u === "string" && u.length <= 500 && (
    /^https:\/\/[^\s"'<>]+$/i.test(u) ||
    (process.env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/[^\s"'<>]*$/i.test(u))
);

/**
 * Banner / announcement links: an internal path ("/menu?category=Diet") or an https URL.
 * Backslashes are rejected: browsers read "/\evil.com" as "//evil.com" (open redirect).
 */
const isSafeLink = (u) => typeof u === "string" && u.length <= 300 && (
    /^\/(?![/\\])[^\s"'<>\\]*$/.test(u) ||
    /^https:\/\/[^\s"'<>]+$/i.test(u)
);

const cleanImage = (v) => {
    const s = typeof v === "string" ? v.trim() : "";
    return s && isSafeImageUrl(s) ? s : "";
};

const cleanLink = (v) => {
    const s = typeof v === "string" ? v.trim() : "";
    return s && isSafeLink(s) ? s : "";
};

module.exports = { isSafeImageUrl, isSafeLink, cleanImage, cleanLink };
