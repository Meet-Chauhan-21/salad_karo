const path = require("path");
const fs = require("fs");
const dotenv = require("dotenv");

/**
 * Loads environment variables once:
 *   development → .env.local (falls back to .env, .env.production)
 *   production  → .env.production (falls back to .env)
 * Variables already set by the host (Vercel, PM2, shell) always win.
 */
const loadEnv = () => {
    const root = path.resolve(__dirname, "../..");
    const candidates = process.env.NODE_ENV === "production"
        ? [".env.production", ".env"]
        : [".env.local", ".env", ".env.production"];
    const file = candidates.map((f) => path.join(root, f)).find((f) => fs.existsSync(f));
    if (file) dotenv.config({ path: file });
};

/** Fail fast on missing / weak secrets instead of running with an insecure config. */
const validateEnv = () => {
    const REQUIRED = ["MONGODB_URL", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"];
    const missing = REQUIRED.filter((k) => !process.env[k]);
    if (missing.length) {
        console.error(`❌ Missing required environment variables: ${missing.join(", ")}`);
        process.exit(1);
    }
    if (process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) {
        console.error("❌ JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different");
        process.exit(1);
    }
    if (process.env.NODE_ENV === "production") {
        if (process.env.JWT_ACCESS_SECRET.length < 32 || process.env.JWT_REFRESH_SECRET.length < 32) {
            console.error("❌ JWT secrets must be at least 32 random characters in production. Generate with: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"");
            process.exit(1);
        }
        const missing = ["GOOGLE_CLIENT_ID", "CLOUDINARY_CLOUD_NAME", "RAZORPAY_KEY_ID", "RAZORPAY_WEBHOOK_SECRET"].filter((k) => !process.env[k]);
        if (missing.length) console.warn(`⚠️  Not set: ${missing.join(", ")} — Google sign-in / image uploads / online payments / payment webhooks will not work.`);
    }
};

module.exports = { loadEnv, validateEnv };
