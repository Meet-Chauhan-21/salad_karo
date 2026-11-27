const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const SaladSchema = new Schema({
    name: {
        type: String,
        required: true
    },
    description: {
        type: String,
        required: true
    },
    price: {
        type: Number,
        required: true
    },
    originalPrice: {
        type: Number
    },
    image: {
        type: String,
        required: true
    },
    images: {
        type: [String],
        default: []
    },
    rating: {
        type: Number,
        default: 5
    },
    reviews: {
        type: Number,
        default: 0
    },
    badge: {
        type: String
    },
    category: {
        type: String,
        default: 'Classic'
    },
    // Optional product details shown on the salad page (only when filled in by an admin)
    ingredients: { type: [String], default: [] },
    calories: { type: Number, min: 0 },
    protein: { type: Number, min: 0 },
    carbs: { type: Number, min: 0 },
    fat: { type: Number, min: 0 },
    fiber: { type: Number, min: 0 },
    servingSize: { type: String, default: '' },
    prepTimeMins: { type: Number, min: 0 },
    isActive: {
        type: Boolean,
        default: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

const SaladModel = mongoose.model("salads", SaladSchema);
module.exports = SaladModel;
