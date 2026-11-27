/**
 * Lightweight security middlewares (no extra dependencies).
 */

/**
 * In-memory sliding-window rate limiter.
 * Good enough for a single instance / serverless instance; use Redis for multi-instance scale.
 */
const rateLimit = ({ windowMs = 15 * 60 * 1000, max = 100, message = "Too many requests, please try again later.", keyGenerator } = {}) => {
    const hits = new Map();

    // Periodically drop stale keys so memory doesn't grow forever.
    const cleanup = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of hits) {
            if (entry.resetAt <= now) hits.delete(key);
        }
    }, Math.min(windowMs, 60 * 1000));
    if (cleanup.unref) cleanup.unref();

    return (req, res, next) => {
        const key = keyGenerator ? keyGenerator(req) : (req.ip || req.socket?.remoteAddress || "unknown");
        const now = Date.now();
        let entry = hits.get(key);
        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            hits.set(key, entry);
        }
        entry.count += 1;

        res.setHeader("RateLimit-Limit", String(max));
        res.setHeader("RateLimit-Remaining", String(Math.max(0, max - entry.count)));

        if (entry.count > max) {
            res.setHeader("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
            return res.status(429).json({ message, success: false, code: "RATE_LIMITED" });
        }
        next();
    };
};

/**
 * CSRF guard for cookie-authenticated requests.
 * State-changing requests must carry either a Bearer token or the custom
 * `X-Requested-With` header. Browsers can't send custom headers cross-origin
 * without a CORS preflight, which our CORS policy rejects for unknown origins.
 */
const csrfGuard = (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();
    // Server-to-server webhook: authenticated by its own HMAC signature instead
    if (req.originalUrl.startsWith("/api/orders/razorpay/webhook")) return next();

    const hasBearer = (req.headers.authorization || "").startsWith("Bearer ");
    const xrw = req.headers["x-requested-with"];
    if (hasBearer || xrw) return next();

    return res.status(403).json({ message: "Request blocked (missing CSRF header)", success: false, code: "CSRF" });
};

module.exports = { rateLimit, csrfGuard };
