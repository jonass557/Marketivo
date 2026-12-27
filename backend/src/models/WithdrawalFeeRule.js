const mongoose = require('mongoose');

const withdrawalFeeRuleSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  targetRole: {
    type: String,
    enum: ['ALL', 'VENDOR', 'ADMIN', 'FORWARDER', 'DELIVERY_AGENT'],
    default: 'VENDOR'
  },
  method: {
    type: String,
    enum: ['ALL', 'ORANGE', 'MTN', 'WAVE', 'MOOV', 'MOBICASH', 'AIRTEL', 'VODACOM', 'BANK_TRANSFER'],
    default: 'ALL'
  },
  percentage: {
    type: Number,
    required: true,
    min: 0,
    max: 100
  },
  fixedFee: {
    type: Number,
    default: 0,
    min: 0
  },
  minAmount: {
    type: Number,
    default: 500
  },
  maxAmount: {
    type: Number,
    default: 0 // 0 = illimité
  },
  description: {
    type: String,
    default: ''
  },
  isActive: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('WithdrawalFeeRule', withdrawalFeeRuleSchema);
