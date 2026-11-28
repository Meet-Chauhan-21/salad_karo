const mongoose = require("mongoose");
const connectDB = require("../config/db.config");
const { isCloudinaryConfigured } = require("../config/cloudinary.config");
const { isSmsConfigured, smsProviderName } = require("../services/sms.service");
const { version } = require("../../package.json");

const startedAt = Date.now();

const isSet = (v) => Boolean(v && !/your|xxx|placeholder/i.test(v));

/** Which integrations have their environment variables (values are never exposed). */
const integrations = () => ({
    cloudinary: isCloudinaryConfigured(),
    razorpay: isSet(process.env.RAZORPAY_KEY_ID) && isSet(process.env.RAZORPAY_KEY_SECRET),
    razorpayMode: /^rzp_live_/.test(process.env.RAZORPAY_KEY_ID || '') ? 'live' : /^rzp_test_/.test(process.env.RAZORPAY_KEY_ID || '') ? 'test' : 'off',
    razorpayWebhook: isSet(process.env.RAZORPAY_WEBHOOK_SECRET),
    googleSignIn: isSet(process.env.GOOGLE_CLIENT_ID),
    smsOtp: isSmsConfigured(),
    smsProvider: smsProviderName() || 'off'
});

/** Connects (serverless cold start) and pings MongoDB, with a time limit. */
const checkDatabase = async () => {
    const t0 = Date.now();
    try {
        await Promise.race([
            (async () => {
                await connectDB();
                await mongoose.connection.db.admin().ping();
            })(),
            new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000))
        ]);
        return { status: "connected", latencyMs: Date.now() - t0 };
    } catch (err) {
        console.error("Health check DB error:", err.message);
        return { status: "error", latencyMs: Date.now() - t0 };
    }
};

const report = async () => {
    const database = await checkDatabase();
    return {
        success: database.status === "connected",
        status: database.status === "connected" ? "ok" : "degraded",
        service: "Salad Karo API",
        version,
        environment: process.env.NODE_ENV || "development",
        time: new Date().toISOString(),
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        database,
        integrations: integrations()
    };
};

/** GET /api/health — for uptime monitors and for checking a deployment. 503 when the DB is down. */
const health = async (req, res) => {
    const body = await report();
    res.set("Cache-Control", "no-store");
    res.status(body.success ? 200 : 503).json(body);
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** GET / — small human-readable status page (nothing secret on it). */
const rootPage = async (req, res) => {
    const r = await report();
    const ok = r.success;
    const row = (label, good, text) => `<li><span>${esc(label)}</span><b class="${good ? "ok" : "bad"}">${esc(text)}</b></li>`;
    const i = r.integrations;
    const frontend = (process.env.FRONTEND_URL || "").replace(/\/$/, "");
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Salad Karo API · ${ok ? "Running" : "Degraded"}</title>
<meta name="robots" content="noindex">
<style>
  :root { color-scheme: light; }
  body { margin:0; min-height:100vh; display:grid; place-items:center; background:#F7F7F9; font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; color:#02060C; }
  main { width:min(440px, calc(100% - 32px)); background:#fff; border:1px solid #E9E9EB; border-radius:16px; padding:28px; }
  h1 { margin:0; font-size:22px; } p { margin:4px 0 0; color:#686B78; font-size:14px; }
  .pill { display:inline-flex; align-items:center; gap:6px; margin-top:16px; padding:4px 12px; border-radius:999px; font-weight:700; font-size:13px; background:${ok ? "#EEF8F0" : "#FEF2F2"}; color:${ok ? "#0A6E1A" : "#B91C1C"}; }
  .pill i { width:8px; height:8px; border-radius:50%; background:currentColor; }
  ul { list-style:none; margin:20px 0 0; padding:0; border-top:1px solid #F0F0F5; }
  li { display:flex; justify-content:space-between; gap:12px; padding:10px 0; border-bottom:1px solid #F0F0F5; font-size:14px; }
  li span { color:#686B78; } .ok { color:#0A6E1A; } .bad { color:#B45309; }
  a { color:#0C831F; font-weight:700; text-decoration:none; } a:hover { text-decoration:underline; }
  footer { margin-top:18px; display:flex; gap:16px; font-size:14px; }
</style></head>
<body><main>
  <h1>Salad Karo API</h1>
  <p>Backend for the Salad Karo store and admin panel.</p>
  <span class="pill"><i></i>${ok ? "All systems running" : "Database unreachable"}</span>
  <ul>
    ${row("Database", r.database.status === "connected", r.database.status === "connected" ? `Connected · ${r.database.latencyMs} ms` : "Not connected")}
    ${row("Image uploads (Cloudinary)", i.cloudinary, i.cloudinary ? "Ready" : "Not set")}
    ${row("Online payments (Razorpay)", i.razorpay, i.razorpay ? `Ready · ${i.razorpayMode} mode` : "Not set")}
    ${row("Payment webhook", i.razorpayWebhook, i.razorpayWebhook ? "Ready" : "Not set")}
    ${row("Google sign-in", i.googleSignIn, i.googleSignIn ? "Ready" : "Not set")}
    ${row("Phone OTP (SMS)", i.smsOtp, i.smsOtp ? `Ready · ${i.smsProvider}` : "Not set")}
    ${row("Environment", true, r.environment)}
    ${row("Version", true, r.version)}
  </ul>
  <footer><a href="/api/health">JSON health check</a>${frontend ? `<a href="${esc(frontend)}">Open the store →</a>` : ""}</footer>
</main></body></html>`;
    res.set("Cache-Control", "no-store");
    res.status(ok ? 200 : 503).type("html").send(html);
};

module.exports = { health, rootPage };
