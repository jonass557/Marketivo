const mongoose = require('mongoose');

const withdrawalSchema = new mongoose.Schema({
  ownerType: {
    type: String,
    enum: ['VENDOR', 'ADMIN', 'FORWARDER', 'DELIVERY_AGENT'],
    default: 'VENDOR',
    index: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    default: null,
    index: true
  },
  amount: {
    type: Number,
    required: true,
    min: 500
  },
  feePercentage: {
    type: Number,
    default: 0
  },
  feeAmount: {
    type: Number,
    default: 0
  },
  netAmount: {
    type: Number,
    default: 0
  },
  currency: {
    type: String,
    default: 'XAF',
    uppercase: true
  },
  country: {
    type: String,
    default: 'CM',
    uppercase: true
  },
  operator: {
    type: String,
    enum: ['ORANGE', 'MTN', 'WAVE', 'MOOV', 'AIRTEL', 'MOBICASH', 'VODACOM', 'BANK_TRANSFER', 'WISE', 'PAYONEER', 'IKEECARD'],
    required: true
  },
  settlementCurrency: {
    type: String,
    default: 'XAF',
    uppercase: true
  },
  exchangeRateApplied: {
    type: Number,
    default: 1
  },
  convertedNetAmount: {
    type: Number,
    default: 0
  },
  crossBorderFee: {
    type: Number,
    default: 0
  },
  amlStatus: {
    type: String,
    enum: ['CLEAR', 'FLAGGED', 'APPROVED'],
    default: 'CLEAR'
  },
  amlReason: {
    type: String,
    default: ''
  },
  payoutDetails: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  phoneNumber: {
    type: String,
    required: true,
    trim: true
  },
  status: {
    type: String,
    enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'REJECTED', 'FAILED'],
    default: 'PENDING',
    index: true
  },
  externalReference: {
    type: String,
    unique: true,
    sparse: true
  },
  providerReference: {
    type: String,
    default: ''
  },
  notes: {
    type: String,
    default: ''
  },
  rejectionReason: {
    type: String,
    default: ''
  },
  processedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  processedAt: Date
}, {
  timestamps: true
});

module.exports = mongoose.model('Withdrawal', withdrawalSchema);
