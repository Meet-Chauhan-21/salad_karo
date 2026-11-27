/**
 * Salad Karo API — entry point.
 *  - `npm start` / `npm run dev` runs a normal HTTP server.
 *  - On Vercel this file is imported as a serverless function (see vercel.json); the app is exported.
 */
const { loadEnv, validateEnv } = require("./src/config/env.config");

loadEnv();
validateEnv();

const app = require("./src/app");
const connectDB = require("./src/config/db.config");

if (require.main === module) {
    const PORT = process.env.PORT || 3030;
    const isProduction = process.env.NODE_ENV === "production";
    connectDB()
        .then(() => {
            app.listen(PORT, "0.0.0.0", () => {
                console.log(`🚀 Server running on port ${PORT} (${isProduction ? "production" : "development"})`);
                console.log(`   Allowed frontend: ${process.env.FRONTEND_URL || "(not set)"}`);
            });
        })
        .catch((err) => {
            console.error(`MongoDB Connection Error: ${err.message}`);
            process.exit(1);
        });
}

module.exports = app;
