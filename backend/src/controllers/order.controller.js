const crypto = require("crypto");
const Razorpay = require("razorpay");
const OrderModel = require("../models/order.model");
const UserModel = require("../models/user.model");
const SaladModel = require("../models/salad.model");
const MembershipModel = require("../models/membership.model");
const SettingsModel = require("../models/settings.model");
const KitchenModel = require("../models/kitchen.model");
const { haversineKm } = require("../utils/geo.utils");
const { autoAssignKitchen, setKitchen } = require("../services/kitchen.service");
const { evaluateCoupon } = require("../services/coupon.service");
const { storeStatus } = require("../utils/hours.utils");
const { str, toNumberOrNull, isObjectId, normalizePhone, isValidPhone } = require("../utils/validate.utils");
const { actorLabel, ownOrdersFilter, isOrderOwner } = require("../utils/actor.utils");
const { generateDeliveryOtp, riderEarningFor, releaseRider } = require("../services/delivery.service");
const { applyOrderRating } = require("../services/review.service");

const ORDER_STATUSES = OrderModel.ORDER_STATUSES;
const ADMIN_SETTABLE_STATUSES = ['Placed', 'Confirmed', 'Preparing', 'Ready', 'Out for Delivery', 'Delivered', 'Cancelled', 'Processing'];
// Kitchen partners move their own orders forward; cancelling is left to the owner / managers.
const KITCHEN_SETTABLE_STATUSES = ['Confirmed', 'Preparing', 'Ready', 'Out for Delivery', 'Delivered'];
// Fields customers never need to see (the delivery OTP is select:false and added back only for the customer)
const CUSTOMER_HIDDEN_FIELDS = '-razorpaySignature -kitchenLog -rejectedKitchens -kitchenDistanceKm -refundError -riderLog -riderEarning -riderDistanceKm +deliveryOtp';
// Statuses during which the customer needs to see the delivery OTP
const OTP_VISIBLE_STATUSES = ['Placed', 'Confirmed', 'Preparing', 'Ready', 'Out for Delivery', 'Processing'];
/** Customers see their delivery code only while the order is on its way. */
const customerView = (o) => {
    if (!o) return o;
    if (!OTP_VISIBLE_STATUSES.includes(o.status)) delete o.deliveryOtp;
    return o;
};
const isStoreAdmin = (role) => role === 'admin' || role === 'super_admin';
const MAX_QTY_PER_ITEM = 20;
const MAX_LINES = 30;

const round2 = (n) => Math.round(n * 100) / 100;

const isRazorpayConfigured = () => {
    const id = process.env.RAZORPAY_KEY_ID;
    const secret = process.env.RAZORPAY_KEY_SECRET;
    return Boolean(id && secret && !/your/i.test(id) && !/your/i.test(secret));
};

const getRazorpayInstance = () => isRazorpayConfigured()
    ? new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET })
    : null;

// Mock payments are ONLY allowed in development when real keys are missing.
const mockPaymentsAllowed = () => !isRazorpayConfigured() && process.env.NODE_ENV !== 'production';

/**
 * Refunds a paid online order in full through Razorpay (does not save the order).
 * Returns { refunded, error? }. On failure the order stays "Paid" with refundError set,
 * so the owner sees it in the panel and can retry.
 */
const refundOrderPayment = async (order) => {
    if (order.paymentMethod !== 'Razorpay' || order.paymentStatus !== 'Paid') return { refunded: false, skipped: true };
    if (!order.razorpayPaymentId || order.razorpayPaymentId.startsWith('pay_mock_')) {
        order.paymentStatus = 'Refunded';
        order.refundedAt = new Date();
        order.refundError = '';
        return { refunded: true };
    }
    const razorpay = getRazorpayInstance();
    if (!razorpay) {
        order.refundError = 'Razorpay keys are not configured';
        return { refunded: false, error: order.refundError };
    }
    try {
        const refund = await razorpay.payments.refund(order.razorpayPaymentId, {
            amount: Math.round(order.total * 100),
            speed: 'normal',
            notes: { orderId: String(order._id) }
        });
        order.paymentStatus = 'Refunded';
        order.refundId = refund.id || '';
        order.refundedAt = new Date();
        order.refundError = '';
        return { refunded: true };
    } catch (err) {
        const msg = String(err?.error?.description || err?.message || 'Refund failed').slice(0, 200);
        // Razorpay says it's already fully refunded (e.g. done from the dashboard)
        if (/fully refunded|already been refunded/i.test(msg)) {
            order.paymentStatus = 'Refunded';
            order.refundedAt = order.refundedAt || new Date();
            order.refundError = '';
            return { refunded: true };
        }
        console.error("Razorpay refund failed:", String(order._id), msg);
        order.refundError = msg;
        return { refunded: false, error: msg };
    }
};

/**
 * Builds a priced order from the client's cart. Prices ALWAYS come from the database —
 * the client only sends product ids and quantities.
 */
const buildPricedOrder = async (user, body, settings, options = {}) => {
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) return { error: "Your cart is empty" };
    if (rawItems.length > MAX_LINES) return { error: "Too many items in cart" };

    // Merge duplicate lines
    const qtyById = new Map();
    for (const it of rawItems) {
        const id = String(it?.productId || it?.id || "");
        const qty = Math.floor(Number(it?.quantity));
        if (!isObjectId(id)) return { error: "Some items in your cart are no longer available. Please refresh your cart." };
        if (!Number.isFinite(qty) || qty < 1) return { error: "Invalid quantity in cart" };
        qtyById.set(id, (qtyById.get(id) || 0) + qty);
    }

    const ids = [...qtyById.keys()];
    const [salads, plans] = await Promise.all([
        SaladModel.find({ _id: { $in: ids } }).lean(),
        MembershipModel.find({ _id: { $in: ids } }).lean()
    ]);
    const saladById = new Map(salads.map(s => [String(s._id), s]));
    const planById = new Map(plans.map(p => [String(p._id), p]));

    const items = [];
    for (const [id, qty] of qtyById) {
        const salad = saladById.get(id);
        const plan = planById.get(id);
        if (salad) {
            if (salad.isActive === false) return { error: `${salad.name} is currently unavailable. Please remove it from your cart.` };
            if (qty > MAX_QTY_PER_ITEM) return { error: `Maximum ${MAX_QTY_PER_ITEM} of ${salad.name} per order` };
            items.push({ productId: salad._id, itemType: 'salad', name: salad.name, quantity: qty, price: salad.price, image: salad.image || '' });
        } else if (plan) {
            if (plan.isActive === false) return { error: `${plan.planName} plan is currently unavailable` };
            items.push({ productId: plan._id, itemType: 'membership', name: `${plan.planName} Membership`, quantity: 1, price: plan.price, image: '' });
        } else {
            return { error: "Some items in your cart are no longer available. Please refresh your cart." };
        }
    }

    if (items.filter(i => i.itemType === 'membership').length > 1) {
        return { error: "Only one membership plan can be purchased at a time" };
    }

    const subtotal = round2(items.reduce((s, i) => s + i.price * i.quantity, 0));
    if (settings.minimumOrderValue && subtotal < settings.minimumOrderValue) {
        return { error: `Minimum order value is ₹${settings.minimumOrderValue}` };
    }

    // ---- Coupon (optional) ----
    let discount = 0;
    let couponCode = '';
    let freeDelivery = false;
    let couponError = '';
    const requestedCoupon = str(body?.couponCode, 20).toUpperCase();
    if (requestedCoupon) {
        const applied = await evaluateCoupon({ code: requestedCoupon, subtotal, user });
        if (applied.error) {
            // The bill preview shows the message next to the coupon; placing an order fails instead.
            if (!options.softCoupon) return { error: applied.error };
            couponError = applied.error;
        } else {
            discount = applied.discount;
            couponCode = applied.coupon.code;
            freeDelivery = applied.freeDelivery;
        }
    }

    const taxable = round2(Math.max(0, subtotal - discount));
    const tax = round2(taxable * (settings.taxRate / 100));
    const deliveryFee = subtotal >= settings.freeDeliveryThreshold ? 0 : settings.deliveryFee;
    const delivery = freeDelivery ? 0 : deliveryFee;
    const total = round2(taxable + tax + delivery);

    // ---- Delivery location ----
    const loc = body?.deliveryLocation || {};
    const lat = toNumberOrNull(loc.lat);
    const lng = toNumberOrNull(loc.lng);
    const deliveryLocation = {
        label: str(loc.label, 20),
        houseNo: str(loc.houseNo, 120),
        landmark: str(loc.landmark, 160),
        formattedAddress: str(loc.formattedAddress, 400),
        area: str(loc.area, 160),
        city: str(loc.city, 80),
        pincode: str(loc.pincode, 12),
        lat: lat !== null && lat >= -90 && lat <= 90 ? lat : undefined,
        lng: lng !== null && lng >= -180 && lng <= 180 ? lng : undefined
    };

    const hasSalad = items.some(i => i.itemType === 'salad');
    const addressText = [deliveryLocation.houseNo, deliveryLocation.formattedAddress].filter(Boolean).join(', ') || user.address || '';
    if (hasSalad && !addressText) return { error: "Please add a delivery address" };

    if (hasSalad && settings.deliveryRadiusKm > 0 && settings.storeLat != null && settings.storeLng != null
        && deliveryLocation.lat !== undefined && deliveryLocation.lng !== undefined) {
        const km = haversineKm(settings.storeLat, settings.storeLng, deliveryLocation.lat, deliveryLocation.lng);
        if (km > settings.deliveryRadiusKm) {
            return { error: `Sorry, we don't deliver to this location yet (${km.toFixed(1)} km away, max ${settings.deliveryRadiusKm} km).` };
        }
    }

    const phone = normalizePhone(body?.phone) || user.phone || '';
    if (hasSalad && !isValidPhone(phone)) return { error: "Please add a valid 10-digit mobile number" };

    return {
        order: {
            userId: user._id,
            userEmail: user.email || '',
            userName: user.name || 'User',
            userPhone: phone,
            userAddress: addressText,
            userCity: deliveryLocation.city || user.city || '',
            deliveryLocation: deliveryLocation.formattedAddress ? deliveryLocation : undefined,
            deliveryInstructions: str(body?.deliveryInstructions, 300),
            items,
            subtotal,
            discount,
            couponCode,
            tax,
            delivery,
            total
        },
        deliveryWaived: freeDelivery ? deliveryFee : 0,
        couponError,
        hasMembership: items.some(i => i.itemType === 'membership')
    };
};

/**
 * Marks a Razorpay order as paid exactly once. The conditional update is atomic, so the browser
 * callback and the webhook can arrive together without placing (or routing) the order twice.
 */
const markOrderPaid = async (orderId, { paymentId, signature = '', by = 'payment' }) => {
    const settings = await SettingsModel.getSettings();
    const now = new Date();
    const claimed = await OrderModel.findOneAndUpdate(
        { _id: orderId, paymentStatus: { $ne: 'Paid' } },
        {
            $set: {
                paymentStatus: 'Paid',
                status: 'Placed',
                orderDate: now,
                deliveryDate: new Date(now.getTime() + (settings.estimatedDeliveryMins || 35) * 60 * 1000),
                razorpayPaymentId: paymentId,
                razorpaySignature: signature
            },
            $push: { statusHistory: { status: 'Placed', by, at: now } }
        },
        { new: true }
    );
    if (!claimed) return { order: await OrderModel.findById(orderId), alreadyPaid: true };
    await autoAssignKitchen(claimed);
    await activateMembershipIfAny(claimed);
    return { order: claimed, alreadyPaid: false };
};

/**
 * Asks Razorpay about the payment: it must belong to this Razorpay order, be for the exact amount
 * and be captured (an "authorized" payment is captured here). If Razorpay can't be reached the
 * HMAC signature check — already passed — is relied on.
 */
const confirmWithRazorpay = async (paymentId, rzpOrderId, total) => {
    const razorpay = getRazorpayInstance();
    if (!razorpay) return { ok: true };
    try {
        let payment = await razorpay.payments.fetch(paymentId);
        if (payment.order_id !== rzpOrderId) return { ok: false, message: "This payment does not belong to your order. If money was deducted it will be refunded." };
        if (Number(payment.amount) !== Math.round(total * 100) || payment.currency !== 'INR') {
            return { ok: false, message: "Payment amount does not match the order. If money was deducted it will be refunded." };
        }
        if (payment.status === 'authorized') payment = await razorpay.payments.capture(paymentId, payment.amount, 'INR');
        if (payment.status !== 'captured') return { ok: false, message: "Payment was not completed. Please try again." };
        return { ok: true };
    } catch (err) {
        console.warn("Razorpay payment check skipped:", err?.error?.description || err?.message);
        return { ok: true };
    }
};

/**
 * Razorpay webhook (Dashboard → Webhooks → events: payment.captured, order.paid).
 * Places the order even if the customer closed the browser right after paying.
 * Signed with RAZORPAY_WEBHOOK_SECRET over the raw request body.
 */
const razorpayWebhook = async (req, res) => {
    try {
        const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
        if (!secret) return res.status(503).json({ success: false, message: "Webhook is not configured" });
        const signature = req.headers['x-razorpay-signature'];
        if (!req.rawBody || typeof signature !== 'string') return res.status(400).json({ success: false, message: "Missing signature" });
        const expected = Buffer.from(crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex'));
        const given = Buffer.from(signature);
        if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
            return res.status(400).json({ success: false, message: "Invalid signature" });
        }

        const event = req.body?.event;
        const payment = req.body?.payload?.payment?.entity;
        if (['payment.captured', 'order.paid'].includes(event) && payment?.order_id && payment?.id) {
            const order = await OrderModel.findOne({ razorpayOrderId: String(payment.order_id) });
            if (order && order.paymentStatus !== 'Paid') {
                const reused = await OrderModel.exists({ razorpayPaymentId: String(payment.id), _id: { $ne: order._id } });
                if (!reused && Number(payment.amount) === Math.round(order.total * 100)) {
                    await markOrderPaid(order._id, { paymentId: String(payment.id), by: 'razorpay-webhook' });
                } else {
                    console.warn("Webhook payment ignored (amount mismatch or reused):", payment.id);
                }
            }
        }
        // Always 200 for valid signatures so Razorpay doesn't keep retrying events we don't use
        res.status(200).json({ success: true });
    } catch (err) {
        console.error("Razorpay webhook error:", err);
        res.status(500).json({ success: false });
    }
};

const activateMembershipIfAny = async (order) => {
    const planItem = order.items.find(i => i.itemType === 'membership');
    if (!planItem) return;
    const plan = await MembershipModel.findById(planItem.productId);
    if (!plan) return;
    const start = new Date();
    const end = new Date(start);
    end.setMonth(end.getMonth() + (plan.duration || 1));
    await UserModel.updateOne({ _id: order.userId }, {
        $set: { membership: plan._id, membershipStartDate: start, membershipEndDate: end, membershipStatus: 'Active', ordersUsed: 0 }
    });
};

const ensureStoreCanAccept = (settings, res) => {
    const status = storeStatus(settings);
    if (!status.isOpenNow) {
        res.status(400).json({ success: false, message: status.message || "Store is currently closed" });
        return false;
    }
    return true;
};

/* ------------------------------------------------------------------ */
/*  Bill preview (used by checkout to show exact server-side totals)   */
/* ------------------------------------------------------------------ */
const quoteOrder = async (req, res) => {
    try {
        const settings = await SettingsModel.getSettings();
        const built = await buildPricedOrder(
            req.dbUser,
            { ...req.body, deliveryLocation: req.body?.deliveryLocation || { formattedAddress: 'quote' }, phone: req.body?.phone || '9999999999' },
            settings,
            { softCoupon: true }
        );
        if (built.error) return res.status(400).json({ success: false, message: built.error });
        const { items, subtotal, discount, couponCode, tax, delivery, total } = built.order;
        res.status(200).json({
            success: true,
            quote: { items, subtotal, discount, couponCode, tax, delivery, total, deliveryWaived: built.deliveryWaived, couponError: built.couponError }
        });
    } catch (err) {
        console.error("Quote error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Cash on Delivery                                                   */
/* ------------------------------------------------------------------ */
const createOrder = async (req, res) => {
    try {
        const settings = await SettingsModel.getSettings();
        if (!ensureStoreCanAccept(settings, res)) return;
        if (!settings.codEnabled) return res.status(400).json({ success: false, message: "Cash on Delivery is not available right now" });

        const built = await buildPricedOrder(req.dbUser, req.body, settings);
        if (built.error) return res.status(400).json({ success: false, message: built.error });
        if (built.hasMembership) {
            return res.status(400).json({ success: false, message: "Membership plans require online payment" });
        }

        const order = await OrderModel.create({
            ...built.order,
            deliveryDate: new Date(Date.now() + (settings.estimatedDeliveryMins || 35) * 60 * 1000),
            paymentMethod: 'COD',
            paymentStatus: 'Pending',
            status: 'Placed',
            deliveryOtp: generateDeliveryOtp(),
            statusHistory: [{ status: 'Placed', by: 'customer' }]
        });

        // Route to the nearest open partner kitchen (stays unassigned for the owner if none fits)
        await autoAssignKitchen(order);

        // Remember phone for next time
        if (!req.dbUser.phone && built.order.userPhone) {
            await UserModel.updateOne({ _id: req.dbUser._id }, { $set: { phone: built.order.userPhone } });
        }

        const view = await OrderModel.findById(order._id).select(CUSTOMER_HIDDEN_FIELDS).lean();
        res.status(201).json({ success: true, message: "Order placed successfully", order: customerView(view) });
    } catch (err) {
        console.error("Order creation error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Razorpay                                                           */
/* ------------------------------------------------------------------ */
const createRazorpayOrder = async (req, res) => {
    try {
        const settings = await SettingsModel.getSettings();
        if (!ensureStoreCanAccept(settings, res)) return;
        if (!settings.onlinePaymentEnabled) return res.status(400).json({ success: false, message: "Online payment is not available right now" });

        const built = await buildPricedOrder(req.dbUser, req.body, settings);
        if (built.error) return res.status(400).json({ success: false, message: built.error });

        const amountInPaise = Math.round(built.order.total * 100);
        const razorpay = getRazorpayInstance();
        let rzpOrderId;
        let isMock = false;

        if (razorpay) {
            const rzpOrder = await razorpay.orders.create({
                amount: amountInPaise,
                currency: "INR",
                receipt: `rcpt_${Date.now()}`.slice(0, 40),
                notes: { userId: String(req.dbUser._id) }
            });
            rzpOrderId = rzpOrder.id;
        } else if (mockPaymentsAllowed()) {
            rzpOrderId = `order_mock_${crypto.randomBytes(8).toString('hex')}`;
            isMock = true;
        } else {
            return res.status(503).json({ success: false, message: "Online payment is temporarily unavailable. Please choose Cash on Delivery." });
        }

        // Persist the priced order now; it becomes visible to the kitchen only after payment is verified.
        const order = await OrderModel.create({
            ...built.order,
            paymentMethod: 'Razorpay',
            paymentStatus: 'Pending',
            status: 'Pending Payment',
            razorpayOrderId: rzpOrderId,
            deliveryOtp: generateDeliveryOtp(),
            statusHistory: [{ status: 'Pending Payment', by: 'customer' }]
        });

        res.status(200).json({
            success: true,
            isMock,
            orderId: rzpOrderId,
            dbOrderId: order._id,
            amount: amountInPaise,
            currency: "INR",
            keyId: isMock ? "" : process.env.RAZORPAY_KEY_ID,
            bill: { subtotal: order.subtotal, tax: order.tax, delivery: order.delivery, total: order.total }
        });
    } catch (error) {
        console.error("Create Razorpay Order Error:", error);
        res.status(500).json({ success: false, message: "Could not start payment. Please try again." });
    }
};

const verifyRazorpayPayment = async (req, res) => {
    try {
        const razorpay_order_id = str(req.body?.razorpay_order_id, 100);
        const razorpay_payment_id = str(req.body?.razorpay_payment_id, 100);
        const razorpay_signature = str(req.body?.razorpay_signature, 200);

        if (!razorpay_order_id || !razorpay_payment_id) {
            return res.status(400).json({ success: false, message: "Missing payment details" });
        }

        const order = await OrderModel.findOne({ razorpayOrderId: razorpay_order_id });
        if (!order || String(order.userId) !== String(req.dbUser._id)) {
            return res.status(404).json({ success: false, message: "Order not found for this payment" });
        }

        // Idempotent: already verified
        if (order.paymentStatus === 'Paid') {
            const view = await OrderModel.findById(order._id).select(CUSTOMER_HIDDEN_FIELDS).lean();
            return res.status(200).json({ success: true, message: "Payment already verified", order: customerView(view) });
        }

        let valid = false;
        if (razorpay_order_id.startsWith("order_mock_")) {
            valid = mockPaymentsAllowed();
        } else if (isRazorpayConfigured() && razorpay_signature) {
            const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
                .update(`${razorpay_order_id}|${razorpay_payment_id}`)
                .digest("hex");
            const a = Buffer.from(expected);
            const b = Buffer.from(razorpay_signature);
            valid = a.length === b.length && crypto.timingSafeEqual(a, b);
        }

        if (!valid) {
            order.paymentStatus = 'Failed';
            await order.save();
            return res.status(400).json({ success: false, message: "Payment verification failed. If money was deducted it will be refunded." });
        }

        // Prevent re-using a payment id for a different order
        const reused = await OrderModel.exists({ razorpayPaymentId: razorpay_payment_id, _id: { $ne: order._id } });
        if (reused) return res.status(400).json({ success: false, message: "This payment was already used" });

        // Second check straight with Razorpay: right order, exact amount, money actually captured
        if (!razorpay_order_id.startsWith("order_mock_")) {
            const check = await confirmWithRazorpay(razorpay_payment_id, razorpay_order_id, order.total);
            if (!check.ok) {
                order.paymentStatus = 'Failed';
                await order.save();
                return res.status(400).json({ success: false, message: check.message });
            }
        }

        const { order: placed } = await markOrderPaid(order._id, { paymentId: razorpay_payment_id, signature: razorpay_signature, by: 'payment' });

        if (!req.dbUser.phone && placed.userPhone) {
            await UserModel.updateOne({ _id: req.dbUser._id }, { $set: { phone: placed.userPhone } });
        }

        const view = await OrderModel.findById(placed._id).select(CUSTOMER_HIDDEN_FIELDS).lean();
        res.status(200).json({ success: true, message: "Payment verified and order placed!", order: customerView(view) });
    } catch (error) {
        console.error("Verify payment error:", error);
        res.status(500).json({ success: false, message: "Payment verification error. Contact support if money was deducted." });
    }
};

/** Customer closed the Razorpay popup or payment failed. */
const cancelPendingPayment = async (req, res) => {
    try {
        const razorpay_order_id = str(req.body?.razorpay_order_id, 100);
        await OrderModel.updateOne(
            { razorpayOrderId: razorpay_order_id, userId: req.dbUser._id, status: 'Pending Payment', paymentStatus: { $ne: 'Paid' } },
            { $set: { paymentStatus: 'Failed', status: 'Cancelled' }, $push: { statusHistory: { status: 'Cancelled', by: 'customer' } } }
        );
        res.status(200).json({ success: true });
    } catch (err) {
        console.error("Cancel pending payment error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Customer order history & tracking                                  */
/* ------------------------------------------------------------------ */
const getMyOrders = async (req, res) => {
    try {
        const orders = await OrderModel.find({
            ...ownOrdersFilter(req.dbUser),
            status: { $ne: 'Pending Payment' }
        }).sort({ orderDate: -1 }).limit(100).select(CUSTOMER_HIDDEN_FIELDS).lean();

        res.status(200).json({ success: true, message: "Orders fetched successfully", orders: orders.map(customerView) });
    } catch (err) {
        console.error("Fetch orders error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Legacy route /orders/user/:email — only returns the caller's own orders. */
const getUserOrders = async (req, res) => {
    if (req.params.email && String(req.params.email).toLowerCase() !== (req.dbUser.email || '') && !['admin', 'super_admin'].includes(req.user.role)) {
        return res.status(403).json({ success: false, message: "You can only view your own orders" });
    }
    return getMyOrders(req, res);
};

const getOrderById = async (req, res) => {
    try {
        const { orderId } = req.params;
        if (!isObjectId(orderId)) return res.status(400).json({ success: false, message: "Invalid order id" });
        const order = await OrderModel.findById(orderId).select('-razorpaySignature +deliveryOtp').lean();
        const isAdmin = isStoreAdmin(req.user.role);
        const isKitchen = req.user.role === 'kitchen' && order && String(order.kitchen || '') === String(req.dbUser.kitchen || '');
        const isRider = req.user.role === 'delivery' && order && String(order.rider || '') === String(req.dbUser._id);
        const isOwner = isOrderOwner(order, req.dbUser);
        if (!order || (!isOwner && !isAdmin && !isKitchen && !isRider)) return res.status(404).json({ success: false, message: "Order not found" });
        if (isOwner && !isAdmin && !isKitchen && !isRider) {
            delete order.kitchenLog; delete order.rejectedKitchens; delete order.kitchenDistanceKm; delete order.refundError;
            delete order.riderLog; delete order.riderEarning; delete order.riderDistanceKm;
            customerView(order);
        } else {
            // The door code is the customer's secret: staff and riders never receive it
            delete order.deliveryOtp;
        }
        res.status(200).json({ success: true, order });
    } catch (err) {
        console.error("Get order error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Customer can cancel only before the kitchen starts preparing. */
const cancelMyOrder = async (req, res) => {
    try {
        const { orderId } = req.params;
        if (!isObjectId(orderId)) return res.status(400).json({ success: false, message: "Invalid order id" });
        const order = await OrderModel.findById(orderId);
        if (!isOrderOwner(order, req.dbUser)) {
            return res.status(404).json({ success: false, message: "Order not found" });
        }
        if (!['Placed', 'Processing'].includes(order.status)) {
            return res.status(400).json({ success: false, message: "This order can no longer be cancelled" });
        }
        order.status = 'Cancelled';
        order.statusHistory.push({ status: 'Cancelled', by: 'customer' });
        const refund = await refundOrderPayment(order);
        await order.save();
        const message = refund.refunded
            ? `Order cancelled. Refund of ₹${order.total} started — it reaches your account in 5–7 working days.`
            : refund.skipped ? "Order cancelled" : "Order cancelled. Our team will process your refund shortly.";
        const view = await OrderModel.findById(order._id).select(CUSTOMER_HIDDEN_FIELDS).lean();
        res.status(200).json({ success: true, message, order: customerView(view) });
    } catch (err) {
        console.error("Cancel order error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Admin                                                              */
/* ------------------------------------------------------------------ */
/**
 * Order list for the panel.
 *  - Owner / managers: every order (optionally filtered by ?kitchen=<id> or ?kitchen=unassigned)
 *  - Kitchen partner: only orders routed to their kitchen
 */
const getAllOrders = async (req, res) => {
    try {
        const includePending = req.query?.includePending === 'true' && isStoreAdmin(req.user.role);
        const filter = includePending ? {} : { status: { $ne: 'Pending Payment' } };

        if (req.user.role === 'kitchen') {
            filter.kitchen = req.dbUser.kitchen;
        } else if (req.query?.kitchen === 'unassigned') {
            filter.kitchen = null;
        } else if (isObjectId(req.query?.kitchen)) {
            filter.kitchen = req.query.kitchen;
        }

        if (req.query?.rider === 'none') filter.rider = null;
        else if (isObjectId(req.query?.rider) && req.user.role !== 'kitchen') filter.rider = req.query.rider;

        const select = req.user.role === 'kitchen' ? '-razorpaySignature -rejectedKitchens -riderEarning' : '-razorpaySignature';
        const orders = await OrderModel.find(filter).sort({ orderDate: -1 }).limit(2000).select(select).lean();

        const result = orders.map(o => ({
            ...o,
            userName: o.userName || 'N/A',
            userPhone: o.userPhone || 'N/A',
            userAddress: o.userAddress || 'N/A',
            userCity: o.userCity || '',
            paymentMethod: o.paymentMethod || 'Razorpay',
            paymentStatus: o.paymentStatus || 'Pending'
        }));

        res.status(200).json({ success: true, message: "All orders fetched successfully", orders: result });
    } catch (err) {
        console.error("Fetch all orders error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const updateOrderStatus = async (req, res) => {
    try {
        const { orderId } = req.params;
        const status = str(req.body?.status, 30);
        const paymentStatus = str(req.body?.paymentStatus, 20);
        const isKitchen = req.user.role === 'kitchen';

        if (!isObjectId(orderId)) return res.status(400).json({ success: false, message: "Invalid order id" });
        if (status && !ADMIN_SETTABLE_STATUSES.includes(status)) return res.status(400).json({ success: false, message: "Invalid status value" });
        if (paymentStatus && !['Pending', 'Paid', 'Failed', 'Refunded'].includes(paymentStatus)) {
            return res.status(400).json({ success: false, message: "Invalid payment status" });
        }

        const order = await OrderModel.findById(orderId);
        if (!order) return res.status(404).json({ success: false, message: "Order not found" });
        if (order.status === 'Pending Payment') return res.status(400).json({ success: false, message: "Payment for this order is not complete" });

        if (isKitchen) {
            if (String(order.kitchen || '') !== String(req.dbUser.kitchen)) {
                return res.status(404).json({ success: false, message: "Order not found" });
            }
            // Once a delivery partner has the order, pickup and delivery are confirmed from the rider's app
            if (order.rider && ['Out for Delivery', 'Delivered'].includes(status) && status !== order.status) {
                return res.status(400).json({ success: false, message: `${order.riderName || 'The delivery partner'} will mark this order picked up and delivered` });
            }
            if (['Delivered', 'Cancelled'].includes(order.status) && status && status !== order.status) {
                return res.status(400).json({ success: false, message: `This order is already ${order.status.toLowerCase()}` });
            }
            if (status && status !== order.status && !KITCHEN_SETTABLE_STATUSES.includes(status)) {
                return res.status(403).json({ success: false, message: "Only the store team can cancel an order. Use “Can't take this order” instead." });
            }
            if (paymentStatus && !(paymentStatus === 'Paid' && order.paymentMethod === 'COD')) {
                return res.status(403).json({ success: false, message: "You can only mark cash as collected" });
            }
        }

        let refund = null;
        if (status && status !== order.status) {
            order.status = status;
            order.statusHistory.push({ status, by: isKitchen ? `${order.kitchenName || 'kitchen'} (${actorLabel(req.dbUser)})` : actorLabel(req.dbUser) });
            if (status === 'Out for Delivery' && !order.pickedUpAt) order.pickedUpAt = new Date();
            if (status === 'Delivered') {
                order.deliveryDate = new Date();
                if (order.paymentMethod === 'COD') order.paymentStatus = 'Paid';
                if (order.rider) {
                    const settings = await SettingsModel.getSettings();
                    order.riderEarning = riderEarningFor(order, settings);
                    order.riderLog.push({ rider: order.rider, riderName: order.riderName, action: 'delivered', by: actorLabel(req.dbUser) });
                }
            }
            if (status === 'Cancelled') {
                refund = await refundOrderPayment(order);
                order.riderEarning = 0;
            }
        }
        // Online payment status is owned by Razorpay (verify / webhook / refund); only cash can be marked by hand
        if (paymentStatus && !(order.paymentMethod === 'Razorpay' && paymentStatus !== order.paymentStatus)) order.paymentStatus = paymentStatus;

        await order.save();
        const message = refund?.refunded ? `Order cancelled · ₹${order.total} refunded to the customer`
            : refund?.error ? `Order cancelled, but the automatic refund failed: ${refund.error}` : "Order updated successfully";
        res.status(200).json({ success: true, message, order });
    } catch (err) {
        console.error("Update order status error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Owner / manager: send an order to a specific kitchen, or back to "Unassigned" (kitchenId = null). */
const assignOrderKitchen = async (req, res) => {
    try {
        const { orderId } = req.params;
        const kitchenId = req.body?.kitchenId || null;
        if (!isObjectId(orderId)) return res.status(400).json({ success: false, message: "Invalid order id" });
        if (kitchenId !== null && !isObjectId(kitchenId)) return res.status(400).json({ success: false, message: "Invalid kitchen" });

        const order = await OrderModel.findById(orderId);
        if (!order) return res.status(404).json({ success: false, message: "Order not found" });
        if (['Delivered', 'Cancelled', 'Pending Payment'].includes(order.status)) {
            return res.status(400).json({ success: false, message: `A ${order.status.toLowerCase()} order can't be reassigned` });
        }

        let kitchen = null;
        if (kitchenId) {
            kitchen = await KitchenModel.findById(kitchenId).lean();
            if (!kitchen) return res.status(404).json({ success: false, message: "Kitchen not found" });
            if (!kitchen.isActive) return res.status(400).json({ success: false, message: "This kitchen is turned off" });
        }
        if (String(order.kitchen || '') === String(kitchen?._id || '')) {
            return res.status(200).json({ success: true, message: "No change", order });
        }

        const lat = order.deliveryLocation?.lat;
        const lng = order.deliveryLocation?.lng;
        const distanceKm = kitchen && kitchen.lat != null && lat != null ? haversineKm(kitchen.lat, kitchen.lng, lat, lng) : undefined;
        setKitchen(order, kitchen, { by: actorLabel(req.dbUser), distanceKm });
        if (kitchen) order.rejectedKitchens = (order.rejectedKitchens || []).filter((id) => String(id) !== String(kitchen._id));
        // The rider was going to the old kitchen
        if (order.rider && !order.pickedUpAt) releaseRider(order, { by: actorLabel(req.dbUser), action: 'unassigned' });
        await order.save();

        res.status(200).json({ success: true, message: kitchen ? `Sent to ${kitchen.name}` : "Order moved to Unassigned", order });
    } catch (err) {
        console.error("Assign kitchen error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/**
 * Kitchen partner: "Can't take this order" (before cooking starts).
 * The order is offered to the next nearest kitchen, or goes to the owner's Unassigned queue.
 */
const rejectOrder = async (req, res) => {
    try {
        const { orderId } = req.params;
        if (!isObjectId(orderId)) return res.status(400).json({ success: false, message: "Invalid order id" });
        const order = await OrderModel.findById(orderId);
        if (!order || String(order.kitchen || '') !== String(req.dbUser.kitchen)) {
            return res.status(404).json({ success: false, message: "Order not found" });
        }
        if (!['Placed', 'Confirmed', 'Processing'].includes(order.status)) {
            return res.status(400).json({ success: false, message: "Cooking has started — call the store team to change this order" });
        }

        const reason = str(req.body?.reason, 120);
        const rejectedName = order.kitchenName;
        order.rejectedKitchens = [...(order.rejectedKitchens || []), order.kitchen];
        order.kitchenLog.push({ kitchen: order.kitchen, kitchenName: rejectedName, action: 'rejected', by: `${actorLabel(req.dbUser)}${reason ? ` — ${reason}` : ''}` });
        if (order.rider) releaseRider(order, { by: 'system', action: 'unassigned' });
        order.kitchen = null;
        order.kitchenName = '';
        order.kitchenAssignedAt = undefined;
        order.kitchenDistanceKm = undefined;
        if (order.status !== 'Placed') {
            order.status = 'Placed';
            order.statusHistory.push({ status: 'Placed', by: 'system' });
        }
        await order.save();
        await autoAssignKitchen(order);

        res.status(200).json({ success: true, message: "Order returned. It will be sent to another kitchen." });
    } catch (err) {
        console.error("Reject order error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/** Owner / manager: retry the Razorpay refund of a cancelled, paid online order. */
const retryRefund = async (req, res) => {
    try {
        const { orderId } = req.params;
        if (!isObjectId(orderId)) return res.status(400).json({ success: false, message: "Invalid order id" });
        const order = await OrderModel.findById(orderId);
        if (!order) return res.status(404).json({ success: false, message: "Order not found" });
        if (order.status !== 'Cancelled') return res.status(400).json({ success: false, message: "Only cancelled orders can be refunded here" });
        const r = await refundOrderPayment(order);
        await order.save();
        if (r.skipped) return res.status(400).json({ success: false, message: "Nothing to refund for this order" });
        if (!r.refunded) return res.status(502).json({ success: false, message: `Refund failed: ${r.error}` });
        res.status(200).json({ success: true, message: `₹${order.total} refunded`, order });
    } catch (err) {
        console.error("Retry refund error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* ------------------------------------------------------------------ */
/*  Bulk actions (Orders → List → select with checkboxes)              */
/* ------------------------------------------------------------------ */

const BULK_STATUSES = ['Confirmed', 'Preparing', 'Ready', 'Out for Delivery', 'Delivered', 'Cancelled'];
// Closed orders; anything else is "live" (still on a kitchen's board) and gets an extra warning before deleting.
const DELETABLE_STATUSES = ['Delivered', 'Cancelled', 'Pending Payment'];
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * body: { ids: [...], action: 'status' | 'paid' | 'assign' | 'delete', status?, kitchenId? }
 * Store managers can change status / payment / kitchen; only the owner can delete.
 */
const bulkOrders = async (req, res) => {
    try {
        const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.filter(isObjectId))].slice(0, 500) : [];
        const action = str(req.body?.action, 20);
        if (!ids.length) return res.status(400).json({ success: false, message: "Select at least one order" });
        const by = actorLabel(req.dbUser);

        if (action === 'delete') {
            // The owner can delete any order (e.g. clearing test orders). The panel warns before live ones go.
            if (req.user.role !== 'super_admin') return res.status(403).json({ success: false, message: "Only the owner (Super Admin) can delete orders" });
            const found = await OrderModel.find({ _id: { $in: ids } }).select('status').lean();
            const live = found.filter((o) => !DELETABLE_STATUSES.includes(o.status)).length;
            const result = await OrderModel.deleteMany({ _id: { $in: found.map((o) => o._id) } });
            console.log(`[orders] ${by} deleted ${result.deletedCount} order(s) (${live} live)`);
            return res.status(200).json({
                success: true,
                message: `${plural(result.deletedCount, 'order')} deleted`,
                deleted: found.map((o) => String(o._id)),
                live
            });
        }

        const orders = await OrderModel.find({ _id: { $in: ids } });
        let changed = 0;
        let skipped = 0;
        let refunded = 0;
        let refundFailed = 0;

        if (action === 'status') {
            let bulkSettings = null;
            const status = str(req.body?.status, 30);
            if (!BULK_STATUSES.includes(status)) return res.status(400).json({ success: false, message: "Choose a valid status" });
            for (const order of orders) {
                if (order.status === status) continue;
                if (order.status === 'Pending Payment' || ['Delivered', 'Cancelled'].includes(order.status)) { skipped++; continue; }
                order.status = status;
                order.statusHistory.push({ status, by });
                if (status === 'Out for Delivery' && !order.pickedUpAt) order.pickedUpAt = new Date();
                if (status === 'Delivered') {
                    order.deliveryDate = new Date();
                    if (order.paymentMethod === 'COD') order.paymentStatus = 'Paid';
                    if (order.rider) {
                        bulkSettings = bulkSettings || await SettingsModel.getSettings();
                        order.riderEarning = riderEarningFor(order, bulkSettings);
                    }
                }
                if (status === 'Cancelled') {
                    order.riderEarning = 0;
                    const r = await refundOrderPayment(order);
                    if (r.refunded) refunded++;
                    if (r.error) refundFailed++;
                }
                await order.save();
                changed++;
            }
        } else if (action === 'paid') {
            for (const order of orders) {
                if (order.paymentMethod !== 'COD' || order.status === 'Cancelled' || order.paymentStatus === 'Paid') { skipped++; continue; }
                order.paymentStatus = 'Paid';
                await order.save();
                changed++;
            }
        } else if (action === 'assign') {
            const kitchenId = req.body?.kitchenId || null;
            if (kitchenId !== null && !isObjectId(kitchenId)) return res.status(400).json({ success: false, message: "Invalid kitchen" });
            let kitchen = null;
            if (kitchenId) {
                kitchen = await KitchenModel.findById(kitchenId).lean();
                if (!kitchen) return res.status(404).json({ success: false, message: "Kitchen not found" });
                if (!kitchen.isActive) return res.status(400).json({ success: false, message: "This kitchen is turned off" });
            }
            for (const order of orders) {
                const hasFood = order.items.some((i) => i.itemType !== 'membership');
                if (!hasFood || ['Delivered', 'Cancelled', 'Pending Payment'].includes(order.status)) { skipped++; continue; }
                if (String(order.kitchen || '') === String(kitchen?._id || '')) continue;
                const lat = order.deliveryLocation?.lat;
                const lng = order.deliveryLocation?.lng;
                const distanceKm = kitchen && kitchen.lat != null && lat != null ? haversineKm(kitchen.lat, kitchen.lng, lat, lng) : undefined;
                setKitchen(order, kitchen, { by, distanceKm });
                if (kitchen) order.rejectedKitchens = (order.rejectedKitchens || []).filter((id) => String(id) !== String(kitchen._id));
                if (order.rider && !order.pickedUpAt) releaseRider(order, { by, action: 'unassigned' });
                await order.save();
                changed++;
            }
        } else {
            return res.status(400).json({ success: false, message: "Unknown action" });
        }

        const fresh = await OrderModel.find({ _id: { $in: ids } }).select('-razorpaySignature').lean();
        res.status(200).json({
            success: true,
            message: `${plural(changed, 'order')} updated${refunded ? ` · ${refunded} refunded` : ''}${refundFailed ? ` · ${refundFailed} refund${refundFailed > 1 ? 's' : ''} failed (see the order)` : ''}${skipped ? ` · ${skipped} skipped (already closed or not applicable)` : ''}`,
            changed,
            skipped,
            orders: fresh
        });
    } catch (err) {
        console.error("Bulk orders error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/**
 * Customer rates a delivered order (1–5 stars, once). Each salad in the order also gets these stars
 * as a stars-only review (unless the customer reviewed that salad themselves), so menu ratings come
 * from real customers.
 */
const rateOrder = async (req, res) => {
    try {
        const { orderId } = req.params;
        if (!isObjectId(orderId)) return res.status(400).json({ success: false, message: "Invalid order id" });
        const stars = Math.round(Number(req.body?.stars));
        if (!Number.isFinite(stars) || stars < 1 || stars > 5) return res.status(400).json({ success: false, message: "Choose 1 to 5 stars" });

        const order = await OrderModel.findOne({ _id: orderId, userId: req.dbUser._id });
        if (!order) return res.status(404).json({ success: false, message: "Order not found" });
        if (order.status !== 'Delivered') return res.status(400).json({ success: false, message: "You can rate an order after it is delivered" });
        if (order.rating?.stars) return res.status(400).json({ success: false, message: "You have already rated this order" });

        order.rating = { stars, comment: str(req.body?.comment, 300), at: new Date() };
        await order.save();

        const saladIds = order.items.filter((i) => i.itemType !== 'membership' && i.productId).map((i) => String(i.productId));
        try {
            await applyOrderRating({ userId: req.dbUser._id, userName: req.dbUser.name, orderId: order._id, stars, saladIds, at: order.rating.at });
        } catch (e) {
            // The order rating itself is saved; salad ratings catch up on the next review of that salad
            console.error("Apply order rating to salads failed:", e);
        }

        const view = await OrderModel.findById(order._id).select(CUSTOMER_HIDDEN_FIELDS).lean();
        res.status(200).json({ success: true, message: "Thanks for rating your order!", order: customerView(view) });
    } catch (err) {
        console.error("Rate order error:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

module.exports = {
    retryRefund,
    razorpayWebhook,
    bulkOrders,
    rateOrder,
    quoteOrder,
    createOrder,
    createRazorpayOrder,
    verifyRazorpayPayment,
    cancelPendingPayment,
    getMyOrders,
    getUserOrders,
    getOrderById,
    cancelMyOrder,
    getAllOrders,
    updateOrderStatus,
    assignOrderKitchen,
    rejectOrder,
    refundOrderPayment,
    ORDER_STATUSES
};
