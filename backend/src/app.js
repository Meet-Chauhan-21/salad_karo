const express = require("express");
const mongoose = require("mongoose");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const cors = require("cors");

const connectDB = require("./config/db.config");
const { csrfGuard, rateLimit } = require("./middlewares/security.middleware");
const apiRoutes = require("./routes");
const { health, rootPage } = require("./controllers/health.controller");

// NoSQL-injection note: every controller coerces user input to strings / numbers / ObjectIds
// (see src/utils/validate.utils.js) before it reaches a query, so `{ "$ne": null }` payloads
// can never be used as operators.
mongoose.set("strictQuery", true);

const app = express();
const isProduction = process.env.NODE_ENV === "production";

// Behind Vercel / Nginx: needed so req.ip is the real client IP (rate limiting) and secure cookies work.
app.set("trust proxy", 1);
app.disable("x-powered-by");

/* ----------------------------- CORS ----------------------------- */
const allowedOrigins = new Set(
    [
        process.env.FRONTEND_URL,
        ...(process.env.ALLOWED_ORIGINS || "").split(","),
        "https://saladkaro.vercel.app",
        "https://saladkaro.com",
        "https://www.saladkaro.com",
        "https://saladkaro.store",
        "https://www.saladkaro.store"
    ].map((s) => (s || "").trim().replace(/\/$/, "")).filter(Boolean)
);

app.use(cors({
    origin(origin, callback) {
        // Same-origin requests (via proxy) and server-to-server calls have no Origin header.
        if (!origin) return callback(null, true);
        const isLocalDev = !isProduction && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
        if (isLocalDev || allowedOrigins.has(origin)) return callback(null, true);
        return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
    maxAge: 600
}));

/* ------------------------- Security headers ------------------------- */
app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: false // API only — JSON responses
}));

const WEBHOOK_PATH = "/api/orders/razorpay/webhook";
app.use(express.json({
    limit: "1mb", // images go straight to Cloudinary, so API bodies stay small
    // Razorpay signs the exact bytes it sends, so keep the raw body for the webhook
    verify: (req, res, buf) => { if (req.originalUrl.startsWith(WEBHOOK_PATH)) req.rawBody = buf; }
}));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(cookieParser());

// Global safety net against floods (per IP).
app.use("/api", rateLimit({ windowMs: 60 * 1000, max: 300 }));
app.use("/api", csrfGuard);

// Status page at the backend's root URL + JSON health check (DB ping + which integrations are set)
app.get("/", rateLimit({ windowMs: 60 * 1000, max: 30 }), rootPage);
app.get("/favicon.ico", (req, res) => res.status(204).end());
app.get("/api/health", health);
app.get("/api", (req, res) => res.json({ success: true, service: "Salad Karo API", health: "/api/health" }));

// Make sure the DB is connected before handling requests (important on serverless cold starts).
app.use("/api", async (req, res, next) => {
    try {
        await connectDB();
        next();
    } catch (err) {
        console.error("DB connection error:", err.message);
        res.status(503).json({ success: false, message: "Service temporarily unavailable. Please try again." });
    }
});

/* ----------------------------- Routes ----------------------------- */
app.use("/api", apiRoutes);
app.use("/api", (req, res) => res.status(404).json({ success: false, message: "API route not found" }));
app.use((req, res) => res.status(404).json({ success: false, message: "Not found. The API lives under /api — try /api/health" }));

// Central error handler (bad JSON, payload too large, unexpected errors)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    if (err?.type === "entity.parse.failed") {
        return res.status(400).json({ success: false, message: "Invalid JSON body" });
    }
    if (err?.type === "entity.too.large") {
        return res.status(413).json({ success: false, message: "Request is too large" });
    }
    console.error("Unhandled error:", err);
    res.status(500).json({ success: false, message: "Internal server error" });
});

module.exports = app;
