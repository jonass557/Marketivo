const mongoose = require('mongoose');

const quoteOtherFeeSchema = new mongoose.Schema({
  label: { type: String, required: true, trim: true },
  amount: { type: Number, required: true, min: 0 },
  justification: { type: String, default: '' }
});

const shipmentQuoteSchema = new mongoose.Schema({
  quoteNumber: {
    type: String,
    unique: true
  },
  shipment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ShipmentFolder',
    required: true,
    index: true
  },
  order: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Order',
    default: null
  },
  forwarder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Forwarder',
    required: true,
    index: true
  },
  buyer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    default: null
  },
  // Lignes de tarification détaillées (Cahier des charges Transitaire Section 4)
  collectionFee: { type: Number, default: 0, min: 0 },
  internationalFreightFee: { type: Number, default: 0, min: 0 },
  handlingFee: { type: Number, default: 0, min: 0 },
  warehousingFee: { type: Number, default: 0, min: 0 },
  customsClearanceFee: { type: Number, default: 0, min: 0 },
  localDeliveryFee: { type: Number, default: 0, min: 0 },
  insuranceFee: { type: Number, default: 0, min: 0 },
  otherFees: [quoteOtherFeeSchema],
  totalAmount: { type: Number, default: 0 },
  currency: { type: String, default: 'XAF', uppercase: true },

  estimatedDays: { type: String, default: '7 à 12 jours' },
  transportMode: {
    type: String,
    enum: ['AIR_FREIGHT', 'SEA_FREIGHT', 'LAND_FREIGHT', 'EXPRESS'],
    default: 'AIR_FREIGHT'
  },
  transportConditions: {
    type: String,
    default: 'Séquestre activé : paiement libéré après confirmation de livraison OTP. Toute charge supplémentaire requiert validation préalable.'
  },
  validUntil: {
    type: Date,
    default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  },
  status: {
    type: String,
    enum: ['DRAFT', 'SENT', 'PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED'],
    default: 'DRAFT',
    index: true
  },
  rejectionReason: { type: String, default: '' },
  sentAt: Date,
  respondedAt: Date,
  history: [{
    action: String,
    status: String,
    note: String,
    actorRole: String,
    timestamp: { type: Date, default: Date.now }
  }]
}, {
  timestamps: true
});

shipmentQuoteSchema.pre('validate', function(next) {
  if (!this.quoteNumber) {
    const year = new Date().getFullYear();
    const rand = Math.floor(1000 + Math.random() * 9000);
    this.quoteNumber = `DEV-${year}-${Date.now().toString().slice(-4)}${rand}`;
  }
  const otherTotal = (this.otherFees || []).reduce((sum, f) => sum + (Number(f.amount) || 0), 0);
  this.totalAmount = Math.round(
    (Number(this.collectionFee) || 0) +
    (Number(this.internationalFreightFee) || 0) +
    (Number(this.handlingFee) || 0) +
    (Number(this.warehousingFee) || 0) +
    (Number(this.customsClearanceFee) || 0) +
    (Number(this.localDeliveryFee) || 0) +
    (Number(this.insuranceFee) || 0) +
    otherTotal
  );
  next();
});

module.exports = mongoose.model('ShipmentQuote', shipmentQuoteSchema);
