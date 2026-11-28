/**
 * Helpers for accounts that may have no email (phone sign-in).
 */

/** Short label for audit logs ("who changed this order"): email, else phone, else name. */
const actorLabel = (user) => {
    if (!user) return 'system';
    if (user.email) return user.email;
    if (user.phone) return `+91 ${user.phone}`;
    return user.name || 'user';
};

/**
 * Mongo filter for "orders that belong to this customer". Very old orders were matched by email,
 * so the email is included only when the account really has one (never match on an empty email).
 */
const ownOrdersFilter = (user) => {
    const or = [{ userId: user._id }];
    if (user.email) or.push({ userEmail: user.email });
    return { $or: or };
};

/** true when the order belongs to this customer. */
const isOrderOwner = (order, user) => Boolean(order && user && (
    String(order.userId || '') === String(user._id) ||
    (user.email && order.userEmail && order.userEmail === user.email)
));

module.exports = { actorLabel, ownOrdersFilter, isOrderOwner };
