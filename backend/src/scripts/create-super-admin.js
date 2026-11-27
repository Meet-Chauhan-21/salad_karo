/**
 * Creates the first Super Admin account.
 *
 * Usage (from /backend):
 *   SEED_SUPER_ADMIN_EMAIL=owner@example.com SEED_SUPER_ADMIN_PASSWORD='Strong#Pass123' npm run seed:super-admin
 *
 * If SEED_SUPER_ADMIN_PASSWORD is not given, a strong random password is generated and printed ONCE.
 * After first login, change the email/password from Admin Panel → My Profile → Login & Security.
 */
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const envPath = ['../../.env.local', '../../.env', '../../.env.production']
    .map(p => path.resolve(__dirname, p))
    .find(p => fs.existsSync(p));
if (envPath) dotenv.config({ path: envPath });

const UserModel = require('../models/user.model');

const seedSuperAdmin = async () => {
    const email = (process.env.SEED_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
    if (!email) {
        console.error('❌ Set SEED_SUPER_ADMIN_EMAIL (and optionally SEED_SUPER_ADMIN_PASSWORD) before running this seeder.');
        process.exit(1);
    }

    const password = process.env.SEED_SUPER_ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url') + '9a';
    if (password.length < 8) {
        console.error('❌ SEED_SUPER_ADMIN_PASSWORD must be at least 8 characters.');
        process.exit(1);
    }

    try {
        await mongoose.connect(process.env.MONGODB_URL);
        console.log('Connected to MongoDB for seeding...');

        const existing = await UserModel.findOne({ email });
        if (existing && !existing.isDeleted) {
            console.log(`⚠️  ${email} already exists (role: ${existing.role}). Nothing changed.`);
            process.exit(0);
        }

        const hash = await bcrypt.hash(password, 12);
        if (existing) {
            existing.set({ role: 'super_admin', password: hash, hasPassword: true, isDeleted: false, isBlocked: false, isActive: true });
            existing.tokenVersion = (existing.tokenVersion || 0) + 1;
            await existing.save();
        } else {
            await UserModel.create({ name: 'Super Admin', email, password: hash, hasPassword: true, role: 'super_admin' });
        }

        console.log(`✅ Super Admin ready: ${email}`);
        if (!process.env.SEED_SUPER_ADMIN_PASSWORD) {
            console.log(`🔑 Generated password (shown only once): ${password}`);
        }
        process.exit(0);
    } catch (error) {
        console.error('Seeding error:', error);
        process.exit(1);
    }
};

seedSuperAdmin();
