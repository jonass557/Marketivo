const mongoose = require('mongoose');

const planPaymentSchema = new mongoose.Schema({
  plan: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SubscriptionPlan',
    required: true
  },
  targetRole: {
    type: String,
    enum: ['VENDOR', 'FORWARDER', 'DELIVERY_AGENT'],
    default: 'VENDOR'
  },
  duration: {
    type: String,
    enum: ['monthly', 'quarterly'],
    default: 'monthly'
  },
  amount: {
    type: Number,
    required: true
  },
  currency: {
    type: String,
    default: 'XAF'
  },
  paymentMethod: {
    type: String,
    default: 'ikeepay'
  },
  operator: {
    type: String,
    default: ''
  },
  phoneNumber: {
    type: String,
    default: ''
  },
  country: {
    type: String,
    default: 'CM'
  },
  customerEmail: {
    type: String,
    default: ''
  },
  externalReference: {
    type: String,
    required: true,
    unique: true
  },
  providerReference: {
    type: String,
    default: ''
  },
  paymentLink: {
    type: String,
    default: ''
  },
  status: {
    type: String,
    enum: ['PENDING', 'PAID', 'FAILED'],
    default: 'PENDING'
  },
  paidAt: Date,
  usedByVendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    default: null
  },
  usedByForwarder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Forwarder',
    default: null
  },
  usedByUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  usedAt: Date
}, {
  timestamps: true
});

planPaymentSchema.index({ externalReference: 1 });
planPaymentSchema.index({ status: 1 });

module.exports = mongoose.model('PlanPayment', planPaymentSchema);
