const mongoose = require('mongoose');

const warehouseSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true // ex: Entrepôt Guangzhou - Baiyun
  },
  country: {
    type: String,
    required: true // ex: Chine
  },
  city: {
    type: String,
    required: true // ex: Guangzhou
  },
  address: {
    type: String,
    required: true // ex: Building 4, Tonghe Industrial Zone, Baiyun District
  },
  postalCode: {
    type: String,
    default: ''
  },
  contactPerson: {
    type: String,
    default: ''
  },
  contactPhone: {
    type: String,
    required: true
  },
  markingCodePrefix: {
    type: String,
    default: 'MKV' // Préfixe de marquage sur les colis
  },
  operatingHours: {
    type: String,
    default: '09:00 - 18:00 (GMT+8)'
  },
  capacityLabel: {
    type: String,
    default: '500 m³ / 50 tonnes'
  },
  availableServices: {
    type: [String],
    default: ['Réception', 'Pesée & Photos', 'Groupage', 'Stockage sécurisé']
  }
});

const routeSchema = new mongoose.Schema({
  originCountry: {
    type: String,
    required: true // ex: Chine
  },
  destinationCountry: {
    type: String,
    required: true // ex: Cameroun
  },
  destinationCity: {
    type: String,
    required: true // ex: Douala
  },
  mode: {
    type: String,
    enum: ['AIR_FREIGHT', 'SEA_FREIGHT', 'LAND_FREIGHT', 'EXPRESS'],
    required: true
  },
  pricePerKg: {
    type: Number,
    required: true // Prix par kg en XAF (ex: 8500 FCFA/kg pour aérien)
  },
  pricePerCbm: {
    type: Number,
    default: 0 // Prix par m3 en XAF (pour fret maritime, ex: 350000 FCFA/CBM)
  },
  minBillingAmount: {
    type: Number,
    default: 5000 // Facturation minimale
  },
  estimatedDaysMin: {
    type: Number,
    default: 7
  },
  estimatedDaysMax: {
    type: Number,
    default: 14
  },
  includesCustoms: {
    type: Boolean,
    default: true // Dédouanement inclus par défaut dans le tarif
  },
  customsFeeNotes: {
    type: String,
    default: 'Dédouanement et formalités portuaires inclus'
  }
});

const forwarderSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true
  },
  companyName: {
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
  logo: {
    type: String,
    default: ''
  },
  description: {
    type: String,
    default: ''
  },
  phone: {
    type: String,
    required: true
  },
  whatsapp: {
    type: String,
    default: ''
  },
  email: {
    type: String,
    required: true
  },
  headquarters: {
    country: { type: String, default: 'Cameroun' },
    city: { type: String, default: 'Douala' },
    address: { type: String, default: '' }
  },

  // Liste des entrepôts (Chine, Turquie, Douala...)
  warehouses: [warehouseSchema],

  // Trajets et tarifs au kg / m3
  routes: [routeSchema],

  // Services proposés
  services: [{
    type: String,
    enum: [
      'AIR_FREIGHT',         // Fret aérien
      'SEA_FREIGHT',         // Fret maritime
      'LAND_FREIGHT',        // Fret terrestre
      'EXPRESS',             // Express rapide
      'GROUPAGE',            // Groupage de colis
      'CUSTOMS_CLEARING',    // Dédouanement
      'INSURANCE',           // Assurance marchandise
      'LOCAL_DELIVERY',      // Livraison à domicile
      'WAREHOUSE_STORAGE'    // Stockage en entrepôt
    ]
  }],
  servedCountries: {
    type: [String],
    default: ['Chine', 'Cameroun']
  },
  payoutDetails: {
    bankName: { type: String, default: '' },
    iban: { type: String, default: '' },
    swift: { type: String, default: '' },
    momoOperator: { type: String, default: 'MTN' },
    momoNumber: { type: String, default: '' },
    wiseEmail: { type: String, default: '' },
    payoneerEmail: { type: String, default: '' }
  },
  twoFactorEnabled: {
    type: Boolean,
    default: false
  },
  notificationPreferences: {
    dashboard: { type: Boolean, default: true },
    email: { type: Boolean, default: true },
    sms: { type: Boolean, default: true },
    push: { type: Boolean, default: true }
  },

  // Vérification KYC entreprise & agrément
  kycStatus: {
    type: String,
    enum: ['NOT_SUBMITTED', 'PENDING', 'VERIFIED', 'REJECTED'],
    default: 'NOT_SUBMITTED'
  },
  businessRegistrationNumber: {
    type: String,
    default: '' // Numéro RCCM ou équivalent
  },
  transportLicenseDoc: {
    type: String,
    default: '' // Licence de transport / agrément douane
  },
  managerIdDoc: {
    type: String,
    default: '' // CNI / Passeport du gérant
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  status: {
    type: String,
    enum: ['PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED', 'DISABLED'],
    default: 'PENDING'
  },

  // Équipe & agents gérant le compte transitaire (Section 16.2)
  teamAgents: [{
    name: { type: String, required: true },
    email: { type: String, default: '' },
    phone: { type: String, default: '' },
    role: { type: String, enum: ['MANAGER', 'WAREHOUSE_AGENT', 'CUSTOMS_BROKER', 'SUPPORT'], default: 'WAREHOUSE_AGENT' },
    warehouseCity: { type: String, default: '' },
    isActive: { type: Boolean, default: true }
  }],

  // Frais annexes & conditions de responsabilité (optionnels, configurés uniquement par le transitaire)
  extraFeesConfig: {
    packagingFeeXaf: { type: Number, default: 0, min: 0 },
    storagePerDayXaf: { type: Number, default: 0, min: 0 },
    customsHandlingFeeXaf: { type: Number, default: 0, min: 0 },
    insurancePercentage: { type: Number, default: 0, min: 0, max: 100 }
  },

  // Frais DDP / DAP configurables et optionnels au niveau des paramètres du transitaire
  customsPricingConfig: {
    ddpEnabled: { type: Boolean, default: false },
    ddpFixedFeeXaf: { type: Number, default: 0, min: 0 },
    ddpPercentage: { type: Number, default: 0, min: 0, max: 100 },
    ddpNote: { type: String, default: '' },
    dapEnabled: { type: Boolean, default: false },
    dapFixedFeeXaf: { type: Number, default: 0, min: 0 },
    dapPercentage: { type: Number, default: 0, min: 0, max: 100 },
    dapNote: { type: String, default: '' }
  },

  // Transporteurs internationaux choisis / ajoutés par le transitaire (optionnels)
  internationalCarriers: [{
    code: { type: String, trim: true, default: '' },
    name: { type: String, required: true, trim: true },
    mode: { type: String, enum: ['AIR_FREIGHT', 'SEA_FREIGHT', 'LAND_FREIGHT', 'EXPRESS'], default: 'AIR_FREIGHT' },
    feeXaf: { type: Number, default: 0, min: 0 },
    estimatedDays: { type: String, default: '' },
    enabled: { type: Boolean, default: true },
    notes: { type: String, default: '' }
  }],

  // Frais par kg selon le type de marchandise (configurables par l'admin à la création et par le transitaire)
  goodsTypePricing: [{
    goodsType: { type: String, required: true, trim: true },
    mode: { type: String, enum: ['AIR_FREIGHT', 'SEA_FREIGHT', 'LAND_FREIGHT', 'EXPRESS'], default: 'AIR_FREIGHT' },
    pricePerKgXaf: { type: Number, required: true, min: 0 },
    minWeightKg: { type: Number, default: 1, min: 0 },
    notes: { type: String, default: '' }
  }],
  liabilityTerms: {
    type: String,
    default: 'Responsabilité plafonnée à la valeur déclarée si assurance souscrite ; inspection photographique réalisée dès réception à l\'entrepôt.'
  },
  avgDeliveryDays: {
    type: Number,
    default: 10
  },
  reviews: [{
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    userName: { type: String, default: 'Client' },
    rating: { type: Number, min: 1, max: 5, required: true },
    comment: { type: String, default: '' },
    shipmentFolder: { type: mongoose.Schema.Types.ObjectId, ref: 'ShipmentFolder' },
    createdAt: { type: Date, default: Date.now }
  }],

  // Évaluations & Stats
  rating: {
    type: Number,
    default: 5.0,
    min: 0,
    max: 5
  },
  totalReviews: {
    type: Number,
    default: 0
  },
  totalShipments: {
    type: Number,
    default: 0
  },
  completedShipments: {
    type: Number,
    default: 0
  },

  // Portefeuille & commissions
  walletBalance: {
    type: Number,
    default: 0
  },
  pendingBalance: {
    type: Number,
    default: 0
  },
  totalEarned: {
    type: Number,
    default: 0
  },
  totalWithdrawn: {
    type: Number,
    default: 0
  },
  commissionRate: {
    type: Number,
    default: 5 // 5% commission plateforme
  }
}, {
  timestamps: true
});

forwarderSchema.index({ status: 1, isVerified: 1 });
forwarderSchema.index({ companyName: 'text', description: 'text' });

module.exports = mongoose.model('Forwarder', forwarderSchema);
