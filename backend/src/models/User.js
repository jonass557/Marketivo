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
