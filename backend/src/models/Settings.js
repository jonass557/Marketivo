const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema({
  _id: {
    type: String,
    default: 'main'
  },
  // Boutique
  storeName: { type: String, default: 'Marketivo' },
  storeLogo: String,
  storeDescription: String,
  storeEmail: String,
  storePhone: String,
  storeAddress: String,

  // Devise principale (FCFA XAF / XOF)
  currency: { type: String, default: 'XAF' },
  currencySymbol: { type: String, default: 'FCFA' },
  currencyPosition: { type: String, default: 'after' },

  // Notifications Admin
  adminEmail: String,
  adminWhatsApp: String,
  orderNotifications: { type: Boolean, default: true },
  stockAlerts: { type: Boolean, default: true },

  // Thème
  primaryColor: { type: String, default: '#f97316' },
  secondaryColor: { type: String, default: '#1f2937' },
  accentColor: { type: String, default: '#10b981' },

  // Modération des produits & Sécurité (Cahier des charges 4.3)
  productModeration: { type: Boolean, default: false },
  prohibitedProducts: {
    type: [String],
    default: [
      'Armes à feu, munitions et explosifs',
      'Produits pharmaceutiques et médicaments non autorisés',
      'Contrefaçons, répliques et copies illégales',
      'Drogues, stupéfiants et substances illicites',
      'Faux documents d’identité, diplômes frauduleux',
      'Contenus violents, haineux ou pornographiques',
      'Logiciels malveillants, virus et outils de piratage'
    ]
  },

  // Système de Séquestre / Escrow (Cahier des charges 4.6)
  escrowHoldDays: { type: Number, default: 3 }, // Délai de libération des fonds vendeur

  // Frais de service (Cahier des charges 4.5)
  serviceFeeFixed: { type: Number, default: 0 },
  serviceFeePercentage: { type: Number, default: 0 },

  // Livraison & Zones configurables (Cahier des charges 4.7)
  enableShipping: { type: Boolean, default: true },
  freeShippingThreshold: { type: Number, default: 50000 },
  defaultShippingFee: { type: Number, default: 2000 },
  estimatedDelivery: { type: String, default: '24-48h' },
  deliveryZones: [{
    city: { type: String, required: true },
    quarter: { type: String, default: 'Tous les quartiers' },
    fee: { type: Number, required: true },
    estimatedDays: { type: String, default: '24-48h' }
  }],

  // Paiement local
  enableMobileMoney: { type: Boolean, default: true },
  enableOrangeMoney: { type: Boolean, default: true },
  enableCashOnDelivery: { type: Boolean, default: true },

  // Stripe
  enableStripe: { type: Boolean, default: false },
  stripePublicKey: String,
  stripeSecretKey: String,
  stripeWebhookSecret: String,

  // PayPal
  enablePaypal: { type: Boolean, default: false },
  paypalClientId: String,
  paypalClientSecret: String,
  paypalMode: { type: String, default: 'sandbox' },

  // CinetPay
  enableCinetpay: { type: Boolean, default: false },
  cinetpayApiKey: String,
  cinetpaySiteId: String,
  cinetpaySecretKey: String,
  cinetpayMode: { type: String, default: 'test' },

  // Multi-boutiques & Commissions sur les retraits vendeurs
  maxShopsPerVendor: { type: Number, default: 3, min: 1 },
  vendorWithdrawalFeePercentage: { type: Number, default: 2.5, min: 0, max: 100 },
  vendorWithdrawalFixedFee: { type: Number, default: 0, min: 0 },

  // Commissions globales sur les produits (0% : aucune commission ni frais sur les achats — uniquement sur les retraits)
  physicalCommissionPercentage: { type: Number, default: 0, min: 0, max: 100 },
  digitalCommissionPercentage: { type: Number, default: 0, min: 0, max: 100 },
  applySettingsCommission: { type: Boolean, default: false },

  // iKeepay Mobile Money (H2H - Live)
  enableIkeepay: { type: Boolean, default: true },
  ikeepayPublicKey: String,
  ikeepaySecretKey: String,

  // Cartes Virtuelles Visa/Mastercard (iKeeCard)
  enableIkeecard: { type: Boolean, default: true },
  ikeecardMode: { type: String, enum: ['live', 'sandbox'], default: 'live' },
  ikeecardSecretKey: String,
  ikeecardCreationFeeUsd: { type: Number, default: 2.0, min: 0 },

  // Extension internationale (Cahier des charges Section 15)
  internationalEnabled: { type: Boolean, default: true },
  rolloutStage: {
    type: String,
    enum: ['STAGE_1_AFRICA', 'STAGE_2_ASIA', 'STAGE_3_GLOBAL'],
    default: 'STAGE_3_GLOBAL'
  },
  cdnBaseUrl: { type: String, default: '' },
  allowedOriginCountries: {
    type: [String],
    default: ['Cameroun', 'Chine', 'Nigeria', 'Côte d\'Ivoire', 'France', 'Turquie', 'Émirats Arabes Unis', 'USA', 'Ghana', 'Sénégal', 'Royaume-Uni', 'Allemagne', 'Canada', 'Maroc', 'Belgique']
  },
  restrictedCountries: {
    type: [String],
    default: []
  },
  // Taux de change (par rapport à 1 unité de devise vers XAF)
  exchangeRates: {
    type: mongoose.Schema.Types.Mixed,
    default: {
      XAF: 1,
      XOF: 1,
      CNY: 85.5,
      NGN: 0.42,
      USD: 618.0,
      EUR: 655.957,
      GBP: 785.0,
      GHS: 41.0,
      KES: 4.8,
      ZAR: 34.0,
      MAD: 62.0,
      TND: 198.0,
      CAD: 445.0,
      TRY: 18.0,
      AED: 168.0
    }
  },
  lastFxSyncAt: Date,
  fxSpreadPercentage: { type: Number, default: 1.5, min: 0, max: 50 },
  crossBorderFeePercentage: { type: Number, default: 0, min: 0, max: 50 },
  internationalEscrowHoldDays: { type: Number, default: 14, min: 1 },
  internationalEscrowMaxDays: { type: Number, default: 30, min: 1 },
  newForeignVendorSalesCap: { type: Number, default: 500000, min: 0 },
  amlDailyLimit: { type: Number, default: 2000000, min: 0 },
  amlKycEnhancedThreshold: { type: Number, default: 500000, min: 0 },
  prohibitedImportRules: [{
    country: { type: String, default: 'ALL' },
    keywords: { type: [String], default: [] }
  }],
  translationApiEnabled: { type: Boolean, default: true },
  gdprComplianceEnabled: { type: Boolean, default: true },
  internationalTermsUrl: { type: String, default: '/page/conditions-internationales' },

  // Module Transitaires (0% commission sur les achats/transit — commissions uniquement sur les retraits)
  forwarderCommissionPercentage: { type: Number, default: 0 },
  forwardersEnabled: { type: Boolean, default: true },

  // Paramètres COD Commandes Locales & Rémunération Livreurs (Sections 4, 8, 9, 12, 15, 20)
  codDefaultCircuit: {
    type: String,
    enum: ['MARKETPLACE_ESCROW', 'DIRECT_TO_VENDOR'], // Option A vs Option B
    default: 'MARKETPLACE_ESCROW'
  },
  codDriverFeeType: {
    type: String,
    enum: ['PERCENTAGE_OF_SHIPPING', 'FIXED', 'BY_ZONE', 'BY_DISTANCE'],
    default: 'PERCENTAGE_OF_SHIPPING'
  },
  codDriverFeeValue: { type: Number, default: 100, min: 0 }, // 100% des frais livraison par défaut (ou fixe en XAF)
  codDriverBaseDistanceFee: { type: Number, default: 500, min: 0 },
  codDriverDistanceRatePerKm: { type: Number, default: 250, min: 0 },
  codDriverBonusThresholdCount: { type: Number, default: 10, min: 1 },
  codDriverBonusAmountXaf: { type: Number, default: 0, min: 0 },
  codDriverCommissionPct: { type: Number, default: 0, min: 0, max: 100 },
  codDriverPayoutFrequency: {
    type: String,
    enum: ['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'ON_DEMAND'],
    default: 'WEEKLY'
  },
  codAssignmentTimeoutMinutes: { type: Number, default: 30, min: 5 },
  codMaxDeliveryAttempts: { type: Number, default: 3, min: 1 },
  codReturnFeeXaf: { type: Number, default: 0, min: 0 },

  // SEO
  metaTitle: String,
  metaDescription: String,

  // Footer
  footerEmail: String,
  footerPhone: String,
  footerAddress: String
}, {
  timestamps: true
});

module.exports = mongoose.model('Settings', settingsSchema);
