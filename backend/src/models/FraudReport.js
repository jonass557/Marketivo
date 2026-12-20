const mongoose = require('mongoose');

const fraudReportSchema = new mongoose.Schema({
  reportType: {
    type: String,
    enum: ['COUNTERFEIT', 'PROHIBITED_ITEM', 'SCAM_SUSPICION', 'FAKE_REVIEWS', 'OTHER'],
    default: 'COUNTERFEIT'
  },
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    default: null
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    default: null
  },
  reporter: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  reason: {
    type: String,
    required: true
  },
  description: {
    type: String,
    required: true,
    trim: true
  },
  evidenceUrls: [{
    type: String
  }],
  status: {
    type: String,
    enum: ['OPEN', 'UNDER_REVIEW', 'CONFIRMED_TAKEDOWN', 'DISMISSED'],
    default: 'OPEN',
    index: true
  },
  adminNote: {
    type: String,
    default: ''
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  reviewedAt: Date
}, {
  timestamps: true
});

module.exports = mongoose.model('FraudReport', fraudReportSchema);
