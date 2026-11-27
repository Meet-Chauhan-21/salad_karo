const mongoose = require('mongoose');

/**
 * Connects to MongoDB once and re-uses the connection (works for both a normal
 * Node server and serverless functions where the module may be re-invoked).
 */
let connectionPromise = null;

const connectDB = async () => {
    if (mongoose.connection.readyState === 1) return mongoose.connection;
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
    return connectionPromise;
};

mongoose.connection.on('disconnected', () => {
    console.log('MongoDB disconnected!');
});

mongoose.connection.on('error', (err) => {
    console.error(`MongoDB connection error: ${err.message}`);
});

module.exports = connectDB;
