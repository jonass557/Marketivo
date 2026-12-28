const mongoose = require('mongoose');

const virtualCardTxSchema = new mongoose.Schema({
  providerTxId: { type: String, default: '' },
  type: {
    type: String,
    enum: ['topup', 'withdrawal', 'order_payment', 'plan_payment', 'transit_payment', 'wallet_payout', 'creation'],
    required: true
  },
  amountUsd: { type: Number, default: 0 },
  amountXaf: { type: Number, default: 0 },
  status: {
    type: String,
    enum: ['pending', 'completed', 'failed'],
    default: 'completed'
  },
  reference: { type: String, default: '' },
  description: { type: String, default: '' },
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
  planPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlanPayment', default: null },
  shipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'ShipmentFolder', default: null },
  createdAt: { type: Date, default: Date.now }
});

const virtualCardSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  providerId: {
    type: String,
    default: ''
  },
  ikeepayCardId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  brand: {
    type: String,
    enum: ['MasterCard', 'Visa'],
    default: 'MasterCard'
  },
  cardHolderName: {
    type: String,
    required: true
  },
  customerEmail: {
    type: String,
    required: true
  },
  cardNumber: {
    type: String,
    default: ''
  },
  last4: {
    type: String,
    default: ''
  },
  cvv: {
    type: String,
    default: ''
  },
  expiryDate: {
    type: String,
    default: ''
  },
  balance: {
    type: Number,
    default: 0
  },
  currency: {
    type: String,
    default: 'USD'
  },
  status: {
    type: String,
    enum: ['processing', 'active', 'frozen', 'failed'],
    default: 'processing',
    index: true
  },
  isActive: {
    type: Boolean,
    default: false
  },
  isSandbox: {
    type: Boolean,
    default: false
  },
  deletedAt: {
    type: Date,
    default: null
  },
  kycProfile: {
    firstName: { type: String, default: '' },
    lastName: { type: String, default: '' },
    dob: { type: String, default: '' },
    phone: { type: String, default: '' },
    line1: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    postalCode: { type: String, default: '' },
    country: { type: String, default: 'CMR' },
    idType: { type: String, default: 'national_id' },
    idNumber: { type: String, default: '' },
    idImage: { type: String, default: '' }
  },
  transactions: [virtualCardTxSchema],
  lastSyncedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

virtualCardSchema.index({ user: 1, status: 1 });

module.exports = mongoose.model('VirtualCard', virtualCardSchema);
