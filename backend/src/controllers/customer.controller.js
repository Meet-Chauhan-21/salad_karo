const UserModel = require("../models/user.model");
const { normalizeRole } = require("../utils/token.utils");
const OrderModel = require("../models/order.model");
const { revokeAllSessions, toSafeUser } = require("../utils/token.utils");
const { str, isObjectId, escapeRegex } = require("../utils/validate.utils");
const { STAFF_ROLES } = require("./staff.controller");
const { ownOrdersFilter } = require("../utils/actor.utils");

/* ================================================================== */
/*  CUSTOMERS (Admin + Super Admin)                                    */
/* ================================================================== */

const customerFilter = {
    $or: [
        { role: 'user' },
        { role: { $exists: false } },
        { role: null }
    ],
    isDeleted: { $ne: true }
};

const getUsers = async (req, res) => {
    try {
        const search = str(req.query?.search, 100);
        const match = { ...customerFilter };
        if (search) {
            const rx = new RegExp(escapeRegex(search), 'i');
            match.$and = [{ $or: [{ name: rx }, { email: rx }, { phone: rx }, { city: rx }] }];
        }

        const users = await UserModel.aggregate([
            { $match: match },
            { $sort: { createdAt: -1, _id: -1 } },
            {
                $lookup: {
                    from: 'orders',
                    let: { email: { $ifNull: ['$email', ''] }, uid: '$_id' },
                    pipeline: [
                        {
                            $match: {
                                $expr: {
                                    $or: [
                                        { $eq: ['$userId', '$$uid'] },
                                        // legacy orders matched by email — never on an empty email (phone accounts)
                                        { $and: [{ $ne: ['$$email', ''] }, { $eq: ['$userEmail', '$$email'] }] }
                                    ]
                                },
                                status: { $nin: ['Pending Payment', 'Cancelled'] }
                            }
                        },
                        { $group: { _id: null, count: { $sum: 1 }, spent: { $sum: '$total' }, last: { $max: '$orderDate' } } }
                    ],
                    as: 'stats'
                }
            },
            {
                $project: {
                    name: 1, email: 1, phone: 1, phoneVerified: 1, city: 1, address: 1, picture: 1, role: 1,
                    isActive: 1, isBlocked: 1, createdAt: 1, lastLoginAt: 1, membershipStatus: 1, authProvider: 1,
                    addressCount: { $size: { $ifNull: ['$addresses', []] } },
                    totalOrders: { $ifNull: [{ $arrayElemAt: ['$stats.count', 0] }, 0] },
                    totalSpent: { $ifNull: [{ $arrayElemAt: ['$stats.spent', 0] }, 0] },
                    lastOrderAt: { $arrayElemAt: ['$stats.last', 0] }
                }
            }
        ]);

        const result = users.map(u => ({
            _id: u._id,
            name: u.name || 'User',
            email: u.email || '',
            phone: u.phone || '',
            phoneVerified: Boolean(u.phoneVerified),
            city: u.city || '',
            address: u.address || '',
            picture: u.picture || '',
            role: 'user',
            authProvider: u.authProvider || 'local',
            totalOrders: u.totalOrders,
            totalSpent: Math.round((u.totalSpent || 0) * 100) / 100,
            lastOrderAt: u.lastOrderAt || null,
            lastLoginAt: u.lastLoginAt || null,
            membershipStatus: u.membershipStatus || 'None',
            addressCount: u.addressCount,
            joinDate: u.createdAt || (u._id.getTimestamp ? u._id.getTimestamp() : null),
            isActive: u.isActive !== false,
            isBlocked: Boolean(u.isBlocked),
            status: u.isBlocked ? 'blocked' : (u.isActive === false ? 'inactive' : 'active')
        }));

        res.status(200).json({ success: true, message: "Users fetched successfully", users: result });
    } catch (err) {
        console.error("Fetch users error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

const getUserDetail = async (req, res) => {
    try {
        const { userId } = req.params;
        if (!isObjectId(userId)) return res.status(400).json({ message: "Invalid user ID", success: false });

        const user = await UserModel.findById(userId).populate('membership');
        if (!user || user.isDeleted) return res.status(404).json({ message: "User not found", success: false });

        const orders = await OrderModel.find(ownOrdersFilter(user))
            .sort({ orderDate: -1 })
            .limit(200)
            .lean();

        const validOrders = orders.filter(o => !['Pending Payment', 'Cancelled'].includes(o.status));
        const totalSpent = validOrders.reduce((s, o) => s + (o.total || 0), 0);
        const itemCounts = {};
        validOrders.forEach(o => (o.items || []).forEach(i => { itemCounts[i.name] = (itemCounts[i.name] || 0) + (i.quantity || 0); }));
        const favourite = Object.entries(itemCounts).sort((a, b) => b[1] - a[1])[0];

        res.status(200).json({
            success: true,
            user: {
                ...toSafeUser(user),
                isActive: user.isActive !== false,
                isBlocked: Boolean(user.isBlocked),
                lastLoginAt: user.lastLoginAt || null,
                status: user.isBlocked ? 'blocked' : (user.isActive === false ? 'inactive' : 'active'),
                membership: user.membership ? {
                    planName: user.membership.planName,
                    planType: user.membership.planType,
                    saladsPerWeek: user.membership.saladsPerWeek,
                    startDate: user.membershipStartDate,
                    endDate: user.membershipEndDate,
                    status: user.membershipStatus,
                    ordersUsed: user.ordersUsed
                } : null
            },
            stats: {
                totalOrders: validOrders.length,
                totalSpent: Math.round(totalSpent * 100) / 100,
                avgOrderValue: validOrders.length ? Math.round((totalSpent / validOrders.length) * 100) / 100 : 0,
                cancelledOrders: orders.filter(o => o.status === 'Cancelled').length,
                deliveredOrders: orders.filter(o => o.status === 'Delivered').length,
                favouriteItem: favourite ? favourite[0] : null,
                lastOrderAt: validOrders[0]?.orderDate || null
            },
            orders
        });
    } catch (err) {
        console.error("Get user detail error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

/**
 * Block / unblock / activate / deactivate a CUSTOMER account.
 * Body: { action: 'block' | 'unblock' | 'activate' | 'deactivate' }  (legacy: { isActive: boolean })
 */
const updateUserStatus = async (req, res) => {
    try {
        const userId = req.params.userId || req.params.id;
        if (!isObjectId(userId)) return res.status(400).json({ message: "Invalid user ID", success: false });

        const user = await UserModel.findById(userId);
        if (!user || user.isDeleted) return res.status(404).json({ message: "User not found", success: false });
        if (STAFF_ROLES.includes(user.role) || normalizeRole(user.role) !== 'user') {
            return res.status(403).json({ message: "Admin accounts are managed from the Admins page (Super Admin only)", success: false });
        }

        let action = str(req.body?.action, 20);
        if (!action && typeof req.body?.isActive === 'boolean') action = req.body.isActive ? 'activate' : 'deactivate';

        switch (action) {
            case 'block': user.isBlocked = true; break;
            case 'unblock': user.isBlocked = false; break;
            case 'activate': user.isActive = true; user.isBlocked = false; break;
            case 'deactivate': user.isActive = false; break;
            default: return res.status(400).json({ message: "Invalid action", success: false });
        }

        await user.save();
        if (action === 'block' || action === 'deactivate') await revokeAllSessions(user._id);

        res.status(200).json({
            success: true,
            message: `User ${action === 'block' ? 'blocked' : action === 'unblock' ? 'unblocked' : action === 'activate' ? 'activated' : 'deactivated'} successfully`,
            user: {
                _id: user._id,
                isActive: user.isActive !== false,
                isBlocked: Boolean(user.isBlocked),
                status: user.isBlocked ? 'blocked' : (user.isActive === false ? 'inactive' : 'active')
            }
        });
    } catch (err) {
        console.error("Update user status error:", err);
        res.status(500).json({ message: "Internal server error", success: false });
    }
};

module.exports = {
    customerFilter,
    getUsers,
    getUserDetail,
    updateUserStatus
};
