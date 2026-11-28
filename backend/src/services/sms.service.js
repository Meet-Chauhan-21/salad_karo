/**
 * Sends OTP text messages through the provider chosen with SMS_PROVIDER.
 *
 *   SMS_PROVIDER=msg91     MSG91_AUTH_KEY, MSG91_TEMPLATE_ID   (DLT-approved OTP template with ##OTP##)
 *   SMS_PROVIDER=twilio    TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
 *   SMS_PROVIDER=fast2sms  FAST2SMS_API_KEY
 *   SMS_PROVIDER=2factor   TWOFACTOR_API_KEY (+ optional TWOFACTOR_TEMPLATE)
 *
 * Without a provider, development prints the code in the server log and returns it to the
 * browser (shown in a toast) so the login can be tested. Production refuses to send.
 */

const isProduction = () => process.env.NODE_ENV === "production";
const provider = () => String(process.env.SMS_PROVIDER || "").trim().toLowerCase();

const REQUIRED = {
    msg91: ["MSG91_AUTH_KEY", "MSG91_TEMPLATE_ID"],
    twilio: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM"],
    fast2sms: ["FAST2SMS_API_KEY"],
    "2factor": ["TWOFACTOR_API_KEY"]
};

/** true when a real SMS provider is configured. */
const isSmsConfigured = () => {
    const keys = REQUIRED[provider()];
    return Boolean(keys && keys.every((k) => process.env[k] && !/your|xxx/i.test(process.env[k])));
};

/** Dev fallback: no provider and not production → code is logged and returned to the client. */
const isDevSms = () => !isSmsConfigured() && !isProduction();

const withTimeout = (ms = 10000) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    return { signal: ctrl.signal, done: () => clearTimeout(t) };
};

const fail = async (res, name) => {
    let detail = "";
    try { detail = (await res.text()).slice(0, 300); } catch { /* ignore */ }
    throw new Error(`${name} SMS failed (${res.status}) ${detail}`);
};

const senders = {
    async msg91(phone, code) {
        const url = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(process.env.MSG91_TEMPLATE_ID)}&mobile=91${phone}&otp=${code}&otp_length=${code.length}`;
        const t = withTimeout();
        try {
            const res = await fetch(url, { method: "POST", headers: { authkey: process.env.MSG91_AUTH_KEY, "Content-Type": "application/json" }, body: "{}", signal: t.signal });
            if (!res.ok) await fail(res, "MSG91");
            const data = await res.json().catch(() => ({}));
            if (data.type && data.type !== "success") throw new Error(`MSG91 SMS failed: ${data.message || data.type}`);
        } finally { t.done(); }
    },

    async twilio(phone, code, appName) {
        const sid = process.env.TWILIO_ACCOUNT_SID;
        const body = new URLSearchParams({
            To: `+91${phone}`,
            From: process.env.TWILIO_FROM,
            Body: `${code} is your ${appName} login code. It expires in 5 minutes. Do not share it with anyone.`
        });
        const t = withTimeout();
        try {
            const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
                method: "POST",
                headers: {
                    Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
                    "Content-Type": "application/x-www-form-urlencoded"
                },
                body,
                signal: t.signal
            });
            if (!res.ok) await fail(res, "Twilio");
        } finally { t.done(); }
    },

    async fast2sms(phone, code) {
        const t = withTimeout();
        try {
            const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
                method: "POST",
                headers: { authorization: process.env.FAST2SMS_API_KEY, "Content-Type": "application/json" },
                body: JSON.stringify({ route: "otp", variables_values: code, numbers: phone, flash: 0 }),
                signal: t.signal
            });
            if (!res.ok) await fail(res, "Fast2SMS");
            const data = await res.json().catch(() => ({}));
            if (data.return === false) throw new Error(`Fast2SMS failed: ${Array.isArray(data.message) ? data.message.join(", ") : data.message}`);
        } finally { t.done(); }
    },

    async "2factor"(phone, code) {
        const tpl = process.env.TWOFACTOR_TEMPLATE ? `/${encodeURIComponent(process.env.TWOFACTOR_TEMPLATE)}` : "";
        const t = withTimeout();
        try {
            const res = await fetch(`https://2factor.in/API/V1/${encodeURIComponent(process.env.TWOFACTOR_API_KEY)}/SMS/${phone}/${code}${tpl}`, { signal: t.signal });
            if (!res.ok) await fail(res, "2Factor");
            const data = await res.json().catch(() => ({}));
            if (data.Status && data.Status !== "Success") throw new Error(`2Factor failed: ${data.Details || data.Status}`);
        } finally { t.done(); }
    }
};

/**
 * Sends the code. Returns { sent: true } with a real provider, { dev: true } in development
 * without one. Throws when sending is impossible (production without provider) or failed.
 */
const sendOtpSms = async (phone, code, appName = "Salad Karo") => {
    if (isSmsConfigured()) {
        await senders[provider()](phone, code, appName);
        return { sent: true };
    }
    if (isDevSms()) {
        console.log(`\n📱 [DEV OTP] ${code} for +91 ${phone} (set SMS_PROVIDER to send real SMS)\n`);
        return { dev: true };
    }
    const err = new Error("SMS provider is not configured");
    err.code = "SMS_NOT_CONFIGURED";
    throw err;
};

module.exports = { sendOtpSms, isSmsConfigured, isDevSms, smsProviderName: () => (isSmsConfigured() ? provider() : "") };
