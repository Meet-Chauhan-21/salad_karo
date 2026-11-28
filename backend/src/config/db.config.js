const mongoose = require('mongoose');

/**
 * Connects to MongoDB once and re-uses the connection (works for both a normal
 * Node server and serverless functions where the module may be re-invoked).
 */
let connectionPromise = null;
let migrationsPromise = null;

/**
 * Small, idempotent schema migrations that must run before the app can work correctly.
 * Safe to run on every cold start: each step checks first and does nothing when already applied.
 */
const runMigrations = async (conn) => {
    const users = conn.db.collection('users');
    let indexes = [];
    try {
        indexes = await users.indexes();
    } catch (err) {
        if (err?.codeName === 'NamespaceNotFound') indexes = [];
        else throw err;
    }

    // 1. The old `email_1` unique index treats a missing email as a value, so only ONE phone-only
    //    account could exist. Replace it with a partial index that ignores accounts without email.
    const legacyEmail = indexes.find((i) => i.name === 'email_1' && !i.partialFilterExpression);
    if (legacyEmail) {
        await users.dropIndex('email_1');
        console.log('[migrate] dropped legacy users.email_1 index');
    }

    // 2. Make sure the new user / OTP indexes exist (autoIndex may race with the drop above).
    const UserModel = require('../models/user.model');
    const OtpModel = require('../models/otp.model');
    await Promise.all([UserModel.createIndexes(), OtpModel.createIndexes()]);
};

const connectDB = async () => {
    if (mongoose.connection.readyState === 1 && migrationsPromise) {
        await migrationsPromise;
        return mongoose.connection;
    }
    if (!connectionPromise) {
        connectionPromise = mongoose.connect(process.env.MONGODB_URL, {
            serverSelectionTimeoutMS: 10000,
            maxPoolSize: 10
        }).then((conn) => {
            console.log(`MongoDB Connected: ${conn.connection.host}`);
            return conn.connection;
        }).catch((err) => {
            connectionPromise = null; // allow retry on next request
            throw err;
        });
    }
    const conn = await connectionPromise;
    if (!migrationsPromise) {
        migrationsPromise = runMigrations(conn).catch((err) => {
            // Never block the API because of a migration problem; log it and retry on the next cold start.
            console.error('[migrate] failed:', err.message);
        });
    }
    await migrationsPromise;
    return conn;
};

mongoose.connection.on('disconnected', () => {
    console.log('MongoDB disconnected!');
});

mongoose.connection.on('error', (err) => {
    console.error(`MongoDB connection error: ${err.message}`);
});

module.exports = connectDB;
