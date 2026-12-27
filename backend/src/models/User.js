const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String,
    required: true
  },
  fullName: {
    type: String,
    required: true
  },
  role: {
    type: String,
    enum: ['USER', 'VENDOR', 'FORWARDER', 'DELIVERY_AGENT', 'ADMIN', 'SUPER_ADMIN'],
    default: 'USER'
  },
  address: String,
  phone: String,
  avatar: String,
  // Pays de résidence / d'origine, langue, devise & fuseau horaire (Section 15 International)
  country: {
    type: String,
    default: 'Cameroun'
  },
  originCountry: {
    type: String,
    default: 'Cameroun'
  },
  detectedIpCountry: {
    type: String,
    default: ''
  },
  countryVerifiedAt: Date,
  isDemoAccount: {
    type: Boolean,
    default: false
  },
  preferredLanguage: {
    type: String,
    default: 'fr'
  },
  preferredCurrency: {
    type: String,
    default: 'XAF',
    uppercase: true
  },
  timezone: {
    type: String,
    default: 'Africa/Douala'
  },
  phoneOtpCode: String,
  phoneOtpExpires: Date,
  phoneOtpChannel: {
    type: String,
    enum: ['SMS', 'WHATSAPP', ''],
    default: ''
  },
  gdprConsentAt: Date,
  duplicateAccountWarning: { type: Boolean, default: false },
  riskFlags: { type: [String], default: [] },
  // Référence vers le profil vendeur (si role === VENDOR)
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor'
  },
  // Référence vers le profil transitaire (si role === FORWARDER - Section 16)
  forwarder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Forwarder'
  },
  // Transitaire employeur pour un livreur rattaché (Section 10)
  assignedForwarder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Forwarder',
    default: null
  },
  // Profil complet pour les livreurs locaux (Cahier des Charges Livreur Sections 1-24 & COD Local)
  deliveryProfile: {
    driverCategory: {
      type: String,
      enum: ['INDEPENDENT', 'VENDOR_ATTACHED'],
      default: 'INDEPENDENT'
    },
    companyOrShopName: { type: String, default: '' },
    birthDate: { type: String, default: '' },
    approvalStatus: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED', 'DISABLED'],
      default: 'APPROVED'
    },
    rejectionReason: { type: String, default: '' },
    availabilityStatus: {
      type: String,
      enum: ['AVAILABLE', 'UNAVAILABLE', 'ON_BREAK'],
      default: 'AVAILABLE'
    },
    isAvailable: { type: Boolean, default: true },
    city: { type: String, default: 'Douala' },
    quarter: { type: String, default: '' },
    coverageZones: { type: [String], default: [] },
    vehicleType: {
      type: String,
      enum: ['MOTO', 'VOITURE', 'CAMIONNETTE', 'VELO', 'AUTRE'],
      default: 'MOTO'
    },
    vehiclePlateNumber: { type: String, default: '' },
    experience: { type: String, default: '' },
    availabilitySchedule: { type: String, default: 'Lundi - Samedi, 08h - 20h' },
    idDocumentNumber: { type: String, default: '' },
    idDocumentUrl: { type: String, default: '' },
    driverLicenseUrl: { type: String, default: '' },
    vehicleDocsUrl: { type: String, default: '' },
    vehiclePhotoUrl: { type: String, default: '' },
    otherDocsUrls: { type: [String], default: [] },
    maxActiveDeliveries: { type: Number, default: 10, min: 1 },
    // Si rattaché en interne à un vendeur (livreur propre du vendeur), sinon livreur partenaire marketplace
    ownerVendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vendor',
      default: null
    },
    codCircuitOverride: {
      type: String,
      enum: ['', 'MARKETPLACE_ESCROW', 'DIRECT_TO_VENDOR'],
      default: ''
    },
    payoutAccount: {
      channel: { type: String, enum: ['MTN_MOMO', 'ORANGE_MONEY', 'BANK', 'CASH', ''], default: 'MTN_MOMO' },
      accountNumber: { type: String, default: '' },
      accountName: { type: String, default: '' }
    },
    walletBalance: { type: Number, default: 0 },
    totalEarned: { type: Number, default: 0 },
    totalWithdrawn: { type: Number, default: 0 },
    notificationPrefs: {
      dashboard: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
      sms: { type: Boolean, default: false },
      push: { type: Boolean, default: true }
    },
    geolocationEnabled: { type: Boolean, default: false },
    lastLocation: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      updatedAt: Date
    },
    rating: { type: Number, default: 5, min: 0, max: 5 },
    totalRatings: { type: Number, default: 0 },
    completedDeliveries: { type: Number, default: 0 },
    failedDeliveries: { type: Number, default: 0 },
    avgDeliveryMinutes: { type: Number, default: 0 },
    delaysCount: { type: Number, default: 0 }
  },
  // Favoris
  wishlist: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product'
  }],
  isBanned: {
    type: Boolean,
    default: false
  },
  bannedReason: {
    type: String,
    default: ''
  },
  bannedAt: Date,
  resetToken: String,
  resetTokenExpiry: Date
}, {
  timestamps: true
});

module.exports = mongoose.model('User', userSchema);
