const MembershipModel = require('../models/membership.model');
const UserModel = require('../models/user.model');
const { str, toNumberOrNull, isObjectId } = require('../utils/validate.utils');

const PLAN_TYPES = ['Starter', 'Popular', 'Elite'];

/** Whitelist plan fields so arbitrary data can't be written to the DB. */
const parsePlanInput = (body = {}, { partial = false } = {}) => {
    const out = {};
    const need = (k) => body[k] !== undefined || !partial;

    if (need('planName') || body.name !== undefined) {
        const v = str(body.planName ?? body.name, 80);
        if (!v) return { error: 'Plan name is required' };
        out.planName = v;
    }
    if (need('planType')) {
        if (!PLAN_TYPES.includes(body.planType)) return { error: 'Plan type must be Starter, Popular or Elite' };
        out.planType = body.planType;
    }
    if (need('price')) {
        const v = toNumberOrNull(body.price);
        if (v === null || v <= 0 || v > 1000000) return { error: 'Enter a valid price' };
        out.price = v;
    }
    if (need('originalPrice')) {
        const v = toNumberOrNull(body.originalPrice);
        if (v === null || v <= 0 || v > 1000000) return { error: 'Enter a valid original price' };
        out.originalPrice = v;
    }
    if (body.duration !== undefined) {
        const v = toNumberOrNull(body.duration);
        if (v === null || v < 1 || v > 36) return { error: 'Duration must be between 1 and 36 months' };
        out.duration = Math.floor(v);
    }
    if (need('saladsPerWeek')) {
        const v = str(String(body.saladsPerWeek ?? ''), 60);
        if (!v) return { error: 'Salads per week is required' };
        out.saladsPerWeek = v;
    }
    if (body.features !== undefined) {
        out.features = (Array.isArray(body.features) ? body.features : []).map(f => str(f, 160)).filter(Boolean).slice(0, 20);
    }
    if (body.discount !== undefined) {
        const v = toNumberOrNull(body.discount);
        out.discount = v === null ? 0 : Math.min(100, Math.max(0, v));
    }
    if (body.isActive !== undefined) out.isActive = Boolean(body.isActive);
    return { value: out };
};

const createPlan = async (req, res) => {
    try {
        const parsed = parsePlanInput(req.body);
        if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });
        const plan = await MembershipModel.create(parsed.value);
        res.status(201).json({ success: true, message: "Plan created successfully", plan });
    } catch (err) {
        console.error("Create plan error:", err);
        res.status(500).json({ success: false, message: "Error creating plan" });
    }
};

/** Public: plan catalogue only (no subscriber / revenue numbers). */
const getPublicPlans = async (req, res) => {
    try {
        const plans = await MembershipModel.find().lean();
        res.status(200).json(plans.map(p => ({
            _id: p._id, id: p._id, planName: p.planName, planType: p.planType, price: p.price,
            originalPrice: p.originalPrice, duration: p.duration, saladsPerWeek: p.saladsPerWeek,
            features: p.features || [], discount: p.discount, isActive: p.isActive
        })));
    } catch (err) {
        console.error("Fetch plans error:", err);
        res.status(500).json({ success: false, message: "Error fetching plans" });
    }
};

/** Admin: plans with subscriber counts and revenue. */
const getAllPlans = async (req, res) => {
    try {
        const [plans, counts] = await Promise.all([
            MembershipModel.find().lean(),
            UserModel.aggregate([
                { $match: { membershipStatus: 'Active', membership: { $ne: null } } },
                { $group: { _id: '$membership', count: { $sum: 1 } } }
            ])
        ]);
        const countMap = new Map(counts.map(c => [String(c._id), c.count]));

        const plansWithStats = plans.map(plan => {
            const subscribers = countMap.get(String(plan._id)) || 0;
            return { ...plan, id: plan._id, totalSubscribers: subscribers, revenue: subscribers * plan.price };
        });

        res.status(200).json(plansWithStats);
    } catch (err) {
        console.error("Fetch plans error:", err);
        res.status(500).json({ success: false, message: "Error fetching plans" });
    }
};

const updatePlan = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isObjectId(id)) return res.status(400).json({ success: false, message: "Invalid plan id" });
        const parsed = parsePlanInput(req.body, { partial: true });
        if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });
        const plan = await MembershipModel.findByIdAndUpdate(id, { $set: parsed.value }, { new: true, runValidators: true });
        if (!plan) return res.status(404).json({ success: false, message: "Plan not found" });
        res.status(200).json({ success: true, message: "Plan updated", plan });
    } catch (err) {
        console.error("Update plan error:", err);
        res.status(500).json({ success: false, message: "Error updating plan" });
    }
};

const deletePlan = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isObjectId(id)) return res.status(400).json({ success: false, message: "Invalid plan id" });
        const deleted = await MembershipModel.findByIdAndDelete(id);
        if (!deleted) return res.status(404).json({ success: false, message: "Plan not found" });
        res.status(200).json({ success: true, message: "Plan deleted" });
    } catch (err) {
        console.error("Delete plan error:", err);
        res.status(500).json({ success: false, message: "Error deleting plan" });
    }
};

const togglePlanStatus = async (req, res) => {
    try {
        const { id } = req.params;
        if (!isObjectId(id)) return res.status(400).json({ success: false, message: "Invalid plan id" });
        const plan = await MembershipModel.findById(id);
        if (!plan) return res.status(404).json({ success: false, message: "Plan not found" });
        plan.isActive = !plan.isActive;
        await plan.save();
        res.status(200).json({ success: true, message: "Status updated", plan });
    } catch (err) {
        console.error("Toggle plan error:", err);
        res.status(500).json({ success: false, message: "Error updating status" });
    }
};

const getAllSubscriptions = async (req, res) => {
    try {
        const users = await UserModel.find({ membership: { $ne: null }, isDeleted: { $ne: true } }).populate('membership').lean();

        const subscriptions = users
            .filter(user => user.membership)
            .map(user => ({
                id: user._id,
                userId: user._id,
                userName: user.name,
                userEmail: user.email || '',
                userPhone: user.phone,
                planName: user.membership.planName,
                planType: user.membership.planType,
                startDate: user.membershipStartDate,
                endDate: user.membershipEndDate,
                status: user.membershipStatus,
                ordersUsed: user.ordersUsed,
                saladsPerWeek: user.membership.saladsPerWeek
            }));

        res.status(200).json(subscriptions);
    } catch (err) {
        console.error("Fetch subscriptions error:", err);
        res.status(500).json({ success: false, message: "Error fetching subscriptions" });
    }
};

const updateSubscriptionStatus = async (req, res) => {
    try {
        const { userId } = req.params;
        const status = str(req.body?.status, 20);
        if (!isObjectId(userId)) return res.status(400).json({ success: false, message: "Invalid user id" });
        if (!['Active', 'Expired', 'Cancelled'].includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid status" });
        }

        const user = await UserModel.findById(userId);
        if (!user) return res.status(404).json({ success: false, message: "User not found" });

        user.membershipStatus = status;
        await user.save();
        res.status(200).json({ success: true, message: "Subscription status updated", status: user.membershipStatus });
    } catch (err) {
        console.error("Update subscription error:", err);
        res.status(500).json({ success: false, message: "Error updating subscription" });
    }
};

module.exports = {
    createPlan,
    getPublicPlans,
    getAllPlans,
    updatePlan,
    deletePlan,
    togglePlanStatus,
    getAllSubscriptions,
    updateSubscriptionStatus
};
