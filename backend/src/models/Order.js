const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    default: null
  },
  name: String,
  quantity: {
    type: Number,
    required: true,
    min: 1
  },
  price: {
    type: Number,
    required: true
  },
  originalCurrency: {
    type: String,
    default: 'XAF',
    uppercase: true
  },
  originalPrice: {
    type: Number,
    default: null
  },
  commission: {
    type: Number,
    default: 0
  },
  commissionAmount: {
    type: Number,
    default: 0
  },
  // Type de produit (Physique vs Digital)
  productType: {
    type: String,
    enum: ['PHYSICAL', 'DIGITAL'],
    default: 'PHYSICAL'
  },
  digitalType: String,
  digitalFileUrl: String,
  digitalFileName: String,
  digitalAccessLink: String,
  digitalInstructions: String,

  // Protection anti-partage : liens signés temporaires et limitation
  downloadToken: String,
  downloadExpiresAt: Date,
  downloadCount: { type: Number, default: 0 },
  downloadLimit: { type: Number, default: 0 },

  // Variantes sélectionnées (taille, couleur) pour les produits physiques
  selectedVariant: {
    name: String,
    option: String
  },

  // Clé de licence pour produit externe
  licenseKey: String,

  // Prise de rendez-vous pour coaching/consultation
  coachingAppointment: {
    appointmentDate: String,
    timeSlot: String,
    meetingLink: String
  }
});

// Sous-commande découpée par vendeur (Cahier des charges 4.5)
const subOrderSchema = new mongoose.Schema({
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    default: null
  },
  vendorShopName: { type: String, default: '' },
  items: [orderItemSchema],
  subTotal: { type: Number, default: 0 },
  shippingCost: { type: Number, default: 0 },
  commissionAmount: { type: Number, default: 0 },
  status: {
    type: String,
    enum: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'IN_TRANSIT', 'CUSTOMS_CLEARANCE', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'RETURNED'],
    default: 'PENDING'
  },
  escrowStatus: {
    type: String,
    enum: ['HELD', 'RELEASED', 'REFUNDED'],
    default: 'HELD'
  },
  walletCredited: { type: Boolean, default: false },
  deliveryCode: String
});

const orderSchema = new mongoose.Schema({
  orderNumber: {
    type: String,
    unique: true
  },
  invoiceNumber: {
    type: String,
    unique: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null // Peut être null si commande invité pour produit digital
  },
  // Commande invité sans compte obligatoire (Cahier des charges 4.5)
  guestCheckout: {
    isGuest: { type: Boolean, default: false },
    name: String,
    email: String,
    phone: String
  },
  items: [orderItemSchema],
  subOrders: [subOrderSchema], // Découpage par vendeur

  subTotal: {
    type: Number,
    default: 0
  },
  shippingCost: {
    type: Number,
    default: 0
  },
  serviceFee: {
    type: Number,
    default: 0
  },
  discountAmount: {
    type: Number,
    default: 0
  },
  couponCode: {
    type: String,
    default: ''
  },
  totalAmount: {
    type: Number,
    required: true
  },

  // Types de commande
  isDigitalOnly: {
    type: Boolean,
    default: false
  },
  hasDigitalItems: {
    type: Boolean,
    default: false
  },

  // Statuts de livraison conformes au Cahier des Charges 4.7
  status: {
    type: String,
    enum: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'IN_TRANSIT', 'CUSTOMS_CLEARANCE', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'RETURNED'],
    default: 'PENDING'
  },

  // Code unique de confirmation de livraison pour l'acheteur (Cahier des charges 4.7)
  deliveryCode: {
    type: String,
    default: ''
  },
  deliveryMethod: {
    type: String,
    enum: ['STANDARD', 'EXPRESS', 'PICKUP', 'VENDOR_DIRECT', 'PARTNER_HUB', 'FORWARDER', 'DIGITAL'],
    default: 'STANDARD'
  },
  // Multi-devises & Extension internationale (Sections 15.2 - 15.5)
  buyerCurrency: { type: String, default: 'XAF', uppercase: true },
  buyerCurrencyRate: { type: Number, default: 1 },
  totalInBuyerCurrency: { type: Number, default: null },
  destinationCountry: { type: String, default: 'Cameroun' },
  isInternationalOrder: { type: Boolean, default: false },
  shippingMode: {
    type: String,
    enum: ['LOCAL', 'DIRECT_CARRIER', 'PARTNER_HUB', 'FORWARDER'],
    default: 'LOCAL'
  },
  carrier: { type: String, default: '' }, // DHL, FEDEX, UPS, EMS, PARTNER_HUB
  trackingNumber: { type: String, default: '' },
  trackingUrl: { type: String, default: '' },
  estimatedDeliveryRange: { type: String, default: '' },
  customsMode: { type: String, enum: ['DDP', 'DAP'], default: 'DAP' },
  customsEstimateAmount: { type: Number, default: 0 },
  taxEstimateAmount: { type: Number, default: 0 },
  crossBorderFeeAmount: { type: Number, default: 0 },
  gdprConsent: { type: Boolean, default: true },
  fraudRiskScore: { type: Number, default: 0 },
  fraudFlags: { type: [String], default: [] },
  fraudReviewRequired: { type: Boolean, default: false },
  trackingHistory: [{
    status: String,
    location: String,
    description: String,
    timestamp: { type: Date, default: Date.now }
  }],

  // Système de Séquestre (Escrow - Cahier des charges 4.6)
  escrowStatus: {
    type: String,
    enum: ['HELD', 'RELEASED', 'REFUNDED'],
    default: 'HELD'
  },
  escrowReleaseDate: Date,

  // Paiement
  paymentMethod: {
    type: String,
    default: 'cod'
  },
  paymentStatus: {
    type: String,
    enum: ['PENDING', 'PAID', 'FAILED', 'CANCELLED'],
    default: 'PENDING'
  },
  paymentId: String,
  paymentReference: String,
  providerReference: String,

  // Coordonnées de livraison
  shippingAddress: {
    type: String,
    required: true
  },
  city: String,
  phone: String,
  notes: String,

  // Remboursement (Cahier des charges 4.6)
  refund: {
    isRefunded: { type: Boolean, default: false },
    amount: { type: Number, default: 0 },
    reason: { type: String, default: '' },
    refundedAt: Date,
    refundedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },

  totalCommission: {
    type: Number,
    default: 0
  },
  walletCredited: {
    type: Boolean,
    default: false
  },
  digitalWalletCredited: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

orderSchema.index({ orderNumber: 1 });
orderSchema.index({ 'items.vendor': 1 });
orderSchema.index({ deliveryCode: 1 });
orderSchema.index({ status: 1 });

module.exports = mongoose.model('Order', orderSchema);
