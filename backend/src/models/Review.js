const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5
  },
  comment: String,
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  isVerifiedPurchase: {
    type: Boolean,
    default: true
  },
  buyerCountry: {
    type: String,
    default: 'Cameroun'
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Review', reviewSchema);
