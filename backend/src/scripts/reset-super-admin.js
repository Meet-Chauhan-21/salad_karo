/**
 * Emergency tool: re-activates a Super Admin account and resets its password.
 * Use only if every Super Admin is locked out.
 *
 *   RESET_SUPER_ADMIN_EMAIL=owner@example.com RESET_SUPER_ADMIN_PASSWORD='New#Strong123' npm run reset:super-admin
 *
 * All existing sessions of that account are revoked.
 */
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

const envPath = ['../../.env.local', '../../.env', '../../.env.production']
    .map(p => path.resolve(__dirname, p))
    .find(p => fs.existsSync(p));
if (envPath) dotenv.config({ path: envPath });

const UserModel = require('../models/user.model');

async function fixSuperAdmin() {
    const email = (process.env.RESET_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
    const password = process.env.RESET_SUPER_ADMIN_PASSWORD || '';

    if (!email || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        console.error('❌ Set RESET_SUPER_ADMIN_EMAIL and a strong RESET_SUPER_ADMIN_PASSWORD (8+ chars, letters and numbers).');
        process.exit(1);
    }

    try {
        await mongoose.connect(process.env.MONGODB_URL);

        const user = await UserModel.findOneAndUpdate(
            { email },
            {
                $set: {
                    role: 'super_admin',
                    isActive: true,
                    isBlocked: false,
                    isDeleted: false,
                    hasPassword: true,
                    password: await bcrypt.hash(password, 12),
                    sessions: []
                },
                $setOnInsert: { name: 'Super Admin' },
                $inc: { tokenVersion: 1 },
                $unset: { refreshToken: 1 }
            },
            { upsert: true, new: true }
        );
        console.log('✅ Super Admin restored:', user.email);

        const admins = await UserModel.find({ role: { $in: ['admin', 'super_admin'] }, isDeleted: { $ne: true } });
        console.table(admins.map(a => ({ Name: a.name, Email: a.email, Role: a.role, Active: a.isActive, Blocked: a.isBlocked })));
        process.exit(0);
    } catch (err) {
        console.error('Error:', err);
        process.exit(1);
    }
}

fixSuperAdmin();
