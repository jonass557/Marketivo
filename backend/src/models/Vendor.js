const mongoose = require('mongoose');

const vendorSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  shopName: {
    type: String,
    required: true,
    trim: true
  },
  slug: {
    type: String,
    required: true,
    unique: true,
    lowercase: true
  },
  description: {
    type: String,
    default: ''
  },
  logo: {
    type: String,
    default: ''
  },
  banner: {
    type: String,
    default: ''
  },
  phone: {
    type: String,
    required: true
  },
  whatsapp: String,
  email: String,
  address: String,
  city: String,
  country: {
    type: String,
    default: 'Cameroun'
  },
  // Extension internationale (Cahier des charges Section 15.1)
  isInternational: {
    type: Boolean,
    default: false
  },
  isForeignVendor: {
    type: Boolean,
    default: false
  },
  residenceCountry: {
    type: String,
    default: 'Cameroun'
  },
  originCountry: {
    type: String,
    default: 'Cameroun'
  },
  shippingCountries: [{
    type: String,
    default: ['Cameroun']
  }],
  preferredCurrency: {
    type: String,
    default: 'XAF',
    uppercase: true
  },
  preferredSettlementCurrency: {
    type: String,
    default: 'XAF',
    uppercase: true
  },
  monthlySalesCap: {
    type: Number,
    default: 0 // 0 = illimité ; plafond progressif pour nouveaux vendeurs étrangers
  },
  payoutMethod: {
    type: String,
    enum: ['MOBILE_MONEY', 'BANK_TRANSFER', 'WISE', 'PAYONEER'],
    default: 'MOBILE_MONEY'
  },
  payoutDetails: {
    bankName: { type: String, default: '' },
    accountHolder: { type: String, default: '' },
    iban: { type: String, default: '' },
    swiftBic: { type: String, default: '' },
    wiseEmail: { type: String, default: '' },
    payoneerEmail: { type: String, default: '' },
    mobileOperator: { type: String, default: '' },
    mobileNumber: { type: String, default: '' }
  },
  shippingRatesByCountry: [{
    country: { type: String, required: true },
    feeXaf: { type: Number, default: 0 },
    estimatedDays: { type: String, default: '5-12 jours' }
  }],
  warehouseAddress: {
    address: { type: String, default: '' },
    city: { type: String, default: '' },
    country: { type: String, default: '' },
    postalCode: { type: String, default: '' },
    contactPhone: { type: String, default: '' }
  },
  // Personnalisation boutique (Modèle Chariow)
  accentColor: {
    type: String,
    default: '#f97316'
  },
  tagline: {
    type: String,
    default: ''
  },
  theme: {
    type: String,
    default: 'modern'
  },
  // Nom de domaine personnalisé (Cahier des charges 4.2)
  customDomain: {
    type: String,
    default: '',
    lowercase: true,
    trim: true,
    index: true
  },
  customDomainStatus: {
    type: String,
    enum: ['NONE', 'PENDING_DNS', 'VERIFIED'],
    default: 'NONE'
  },
  customDomainVerifiedAt: Date,
  // Business info
  businessType: {
    type: String,
    enum: ['individual', 'company'],
    default: 'individual'
  },
  idDocument: String, // URL du document d'identité
  // KYC Vendeur : CNI + Selfie, vérification obligatoire pour débloquer les retraits
  kycStatus: {
    type: String,
    enum: ['NOT_SUBMITTED', 'PENDING', 'VERIFIED', 'REJECTED'],
    default: 'NOT_SUBMITTED'
  },
  kycIdDocument: {
    type: String,
    default: ''
  },
  kycSelfie: {
    type: String,
    default: ''
  },
  kycBusinessDocument: {
    type: String,
    default: ''
  },
  kycAddressProof: {
    type: String,
    default: ''
  },
  kycDocuments: [{
    label: { type: String, default: 'Document justificatif' },
    url: { type: String, required: true },
    fileName: { type: String, default: '' },
    uploadedAt: { type: Date, default: Date.now }
  }],
  kycNotes: {
    type: String,
    default: ''
  },
  kycSubmittedAt: Date,
  kycVerifiedAt: Date,
  kycRejectionReason: {
    type: String,
    default: ''
  },
  payoutsBlocked: {
    type: Boolean,
    default: true // Par défaut bloqué tant que KYC non vérifié
  },
  // Status
  status: {
    type: String,
    enum: ['PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED'],
    default: 'PENDING'
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  // Ratings
  rating: {
    type: Number,
    default: 0,
    min: 0,
    max: 5
  },
  totalReviews: {
    type: Number,
    default: 0
  },
  totalSales: {
    type: Number,
    default: 0
  },
  totalRevenue: {
    type: Number,
    default: 0
  },
  // Stats hybrides (Chariow + Jumia)
  digitalSales: {
    type: Number,
    default: 0
  },
  physicalSales: {
    type: Number,
    default: 0
  },
  digitalRevenue: {
    type: Number,
    default: 0
  },
  physicalRevenue: {
    type: Number,
    default: 0
  },
  // Portefeuille vendeur (ventes digitales + physiques et retraits)
  wallet: {
    balance: { type: Number, default: 0 },
    pendingBalance: { type: Number, default: 0 },
    digitalEarnings: { type: Number, default: 0 },
    physicalEarnings: { type: Number, default: 0 },
    totalEarned: { type: Number, default: 0 },
    totalWithdrawn: { type: Number, default: 0 }
  },
  // Badges
  badges: [{
    type: String,
    enum: ['NEW', 'TRUSTED', 'TOP_SELLER', 'VERIFIED', 'PREMIUM']
  }],
  // Commission override (if set, overrides subscription commission)
  commissionOverride: {
    type: Number,
    default: null
  },
  // Social media links
  socialLinks: {
    facebook: { type: String, default: '' },
    instagram: { type: String, default: '' },
    twitter: { type: String, default: '' },
    tiktok: { type: String, default: '' },
    youtube: { type: String, default: '' },
    linkedin: { type: String, default: '' },
    website: { type: String, default: '' }
  },
  // Accepted payment methods by vendor
  acceptedPayments: [{
    type: String,
    enum: ['momo_mtn', 'momo_orange', 'cod', 'bank_transfer'],
    default: ['cod']
  }],
  // Modes de livraison physique configurables par le vendeur
  physicalDeliveryConfig: {
    defaultDeliveryMethod: {
      type: String,
      enum: ['', 'STANDARD', 'EXPRESS', 'PICKUP'],
      default: ''
    },
    modes: {
      STANDARD: {
        enabled: { type: Boolean, default: true },
        price: { type: Number, default: 2000, min: 0 },
        label: { type: String, default: 'Livraison Standard' },
        estimatedDays: { type: String, default: '24h - 48h' }
      },
      EXPRESS: {
        enabled: { type: Boolean, default: true },
        price: { type: Number, default: 3500, min: 0 },
        label: { type: String, default: 'Livraison Express' },
        estimatedDays: { type: String, default: 'Le jour même' }
      },
      PICKUP: {
        enabled: { type: Boolean, default: true },
        price: { type: Number, default: 0, min: 0 },
        label: { type: String, default: 'Retrait en boutique / Point relais' },
        estimatedDays: { type: String, default: 'Immédiat' }
      }
    }
  },
  // Online status
  isOnline: {
    type: Boolean,
    default: false
  },
  lastSeen: {
    type: Date,
    default: Date.now
  },
  // Circuit COD applicable au vendeur (Option A = via marketplace, Option B = direct vendeur)
  codPayoutCircuit: {
    type: String,
    enum: ['DEFAULT', 'MARKETPLACE_ESCROW', 'DIRECT_TO_VENDOR'],
    default: 'DEFAULT'
  },
  // Visibility score (calculated from subscription + rating + sales)
  visibilityScore: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true
});

// Index for search and visibility
vendorSchema.index({ status: 1, visibilityScore: -1 });
vendorSchema.index({ shopName: 'text', description: 'text' });

module.exports = mongoose.model('Vendor', vendorSchema);
