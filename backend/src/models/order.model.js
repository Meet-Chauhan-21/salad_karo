const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const ORDER_STATUSES = [
    'Pending Payment',   // Razorpay order created, payment not yet verified
    'Placed',
    'Confirmed',
    'Preparing',
    'Ready',             // food packed, waiting for the delivery partner to pick it up
    'Out for Delivery',
    'Delivered',
    'Cancelled',
    'Processing'         // legacy value kept for old orders
];

const OrderItemSchema = new Schema({
    productId: {
        type: Schema.Types.ObjectId,
        required: false
    },
    itemType: {
        type: String,
        enum: ['salad', 'membership'],
        default: 'salad'
    },
    name: {
        type: String,
        required: true
    },
    quantity: {
        type: Number,
        required: true,
        min: 1
    },
    price: {
        type: Number,
        required: true,
        min: 0
    },
    image: {
        type: String,
        default: ''
    }
});

const DeliveryLocationSchema = new Schema({
    label: { type: String, default: '' },
    houseNo: { type: String, default: '' },
    landmark: { type: String, default: '' },
    formattedAddress: { type: String, default: '' },
    area: { type: String, default: '' },
    city: { type: String, default: '' },
    pincode: { type: String, default: '' },
    lat: { type: Number },
    lng: { type: Number }
}, { _id: false });

const StatusHistorySchema = new Schema({
    status: { type: String, enum: ORDER_STATUSES },
    at: { type: Date, default: Date.now },
    by: { type: String, default: 'system' }
}, { _id: false });

const KitchenLogSchema = new Schema({
    kitchen: { type: Schema.Types.ObjectId, ref: 'kitchens', default: null },
    kitchenName: { type: String, default: '' },
    action: { type: String, enum: ['assigned', 'reassigned', 'unassigned', 'rejected'], required: true },
    by: { type: String, default: 'system' },
    at: { type: Date, default: Date.now }
}, { _id: false });

const OrderSchema = new Schema({
    userId: {
        type: Schema.Types.ObjectId,
        ref: 'users',
        index: true
    },
    // Empty for customers who signed in with their phone number
    userEmail: {
        type: String,
        default: '',
        index: true
    },
    userName: {
        type: String,
        default: ''
    },
    userPhone: {
        type: String,
        default: ''
    },
    userAddress: {
        type: String,
        default: ''
    },
    userCity: {
        type: String,
        default: ''
    },
    deliveryLocation: {
        type: DeliveryLocationSchema,
        default: undefined
    },
    deliveryInstructions: {
        type: String,
        default: '',
        maxlength: 300
    },
    items: [OrderItemSchema],
    subtotal: {
        type: Number,
        required: true
    },
    // Coupon discount on the item total (₹) and the code used
    discount: {
        type: Number,
        default: 0,
        min: 0
    },
    couponCode: {
        type: String,
        default: '',
        index: true
    },
    tax: {
        type: Number,
        required: true
    },
    delivery: {
        type: Number,
        required: true
    },
    total: {
        type: Number,
        required: true
    },
    status: {
        type: String,
        enum: ORDER_STATUSES,
        default: 'Placed'
    },
    statusHistory: {
        type: [StatusHistorySchema],
        default: []
    },
    orderDate: {
        type: Date,
        default: Date.now
    },
    deliveryDate: {
        type: Date
    },
    paymentMethod: {
        type: String,
        enum: ['Razorpay', 'COD'],
        default: 'Razorpay'
    },
    paymentStatus: {
        type: String,
        enum: ['Pending', 'Paid', 'Failed', 'Refunded'],
        default: 'Pending'
    },
    razorpayOrderId: {
        type: String,
        default: '',
        index: true
    },
    razorpayPaymentId: {
        type: String,
        default: ''
    },
    razorpaySignature: {
        type: String,
        default: ''
    },
    // Automatic Razorpay refund when a paid online order is cancelled
    refundId: { type: String, default: '' },
    refundedAt: { type: Date },
    refundError: { type: String, default: '' },

    // ---- Cloud kitchen routing ----
    kitchen: {
        type: Schema.Types.ObjectId,
        ref: 'kitchens',
        default: null,
        index: true
    },
    kitchenName: {
        type: String,
        default: ''
    },
    kitchenAssignedAt: {
        type: Date
    },
    // Distance from the kitchen to the customer when it was assigned (km)
    kitchenDistanceKm: {
        type: Number
    },
    // Kitchens that declined this order (never auto-assigned again)
    rejectedKitchens: {
        type: [Schema.Types.ObjectId],
        default: []
    },
    kitchenLog: {
        type: [KitchenLogSchema],
        default: []
    },

    // ---- Delivery partner (rider) ----
    rider: {
        type: Schema.Types.ObjectId,
        ref: 'users',
        default: null,
        index: true
    },
    riderName: { type: String, default: '' },
    riderPhone: { type: String, default: '' },
    riderAssignedAt: { type: Date },
    pickedUpAt: { type: Date },
    // 4-digit code the customer tells the rider at the door (Swiggy / Zomato style). Hidden from staff views.
    deliveryOtp: { type: String, default: '', select: false },
    // Last position the rider shared while carrying this order (live tracking)
    riderLocation: {
        type: new Schema({ lat: Number, lng: Number, at: Date }, { _id: false }),
        default: undefined
    },
    // What the rider earns for this order (fixed when it is delivered)
    riderEarning: { type: Number, default: 0, min: 0 },
    // Kitchen → customer distance used for the rider's pay (km)
    riderDistanceKm: { type: Number },
    riderLog: {
        type: [new Schema({
            rider: { type: Schema.Types.ObjectId, ref: 'users', default: null },
            riderName: { type: String, default: '' },
            action: { type: String, enum: ['assigned', 'accepted', 'released', 'unassigned', 'picked_up', 'delivered'], required: true },
            by: { type: String, default: 'system' },
            at: { type: Date, default: Date.now }
        }, { _id: false })],
        default: []
    },

    // Customer feedback after delivery (Zomato style)
    rating: {
        type: new Schema({
            stars: { type: Number, min: 1, max: 5, required: true },
            comment: { type: String, default: '', maxlength: 300 },
            at: { type: Date, default: Date.now }
        }, { _id: false }),
        default: undefined
    }
}, { timestamps: true });

OrderSchema.index({ orderDate: -1 });
OrderSchema.index({ status: 1 });
OrderSchema.index({ kitchen: 1, status: 1, orderDate: -1 });
OrderSchema.index({ rider: 1, status: 1, orderDate: -1 });

const OrderModel = mongoose.model("orders", OrderSchema);
OrderModel.ORDER_STATUSES = ORDER_STATUSES;
module.exports = OrderModel;
