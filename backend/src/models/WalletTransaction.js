const mongoose = require('mongoose');

const walletTransactionSchema = new mongoose.Schema({
  ownerType: {
    type: String,
    enum: ['VENDOR', 'ADMIN', 'FORWARDER', 'DELIVERY_AGENT'],
    required: true,
    index: true
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    default: null,
    index: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  type: {
    type: String,
    enum: [
      'SALE_DIGITAL',
      'SALE_PHYSICAL',
      'TRANSIT_EARNING',
      'DELIVERY_EARNING',
      'SUBSCRIPTION_REVENUE',
      'WITHDRAWAL_FEE',
      'COMMISSION_REVENUE',
      'WITHDRAWAL',
      'REFUND_DEBIT'
    ],
    required: true,
    index: true
  },
  direction: {
    type: String,
    enum: ['CREDIT', 'DEBIT'],
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  feeAmount: {
    type: Number,
    default: 0
  },
  netAmount: {
    type: Number,
    default: 0
  },
  balanceAfter: {
    type: Number,
    default: 0
  },
  reference: {
    type: String,
    default: ''
  },
  order: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Order',
    default: null
  },
  withdrawal: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Withdrawal',
    default: null
  },
  description: {
    type: String,
    default: ''
  }
}, {
  timestamps: true
});

walletTransactionSchema.index({ createdAt: -1 });

module.exports = mongoose.model('WalletTransaction', walletTransactionSchema);
