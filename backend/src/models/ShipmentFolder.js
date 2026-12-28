const mongoose = require('mongoose');

const shipmentTrackingUpdateSchema = new mongoose.Schema({
  status: {
    type: String,
    required: true
  },
  location: {
    type: String,
    default: ''
  },
  note: {
    type: String,
    default: ''
  },
  proofUrl: {
    type: String,
    default: ''
  },
  actorRole: {
    type: String,
    default: ''
  },
  actorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
});

const threePartyMessageSchema = new mongoose.Schema({
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  senderRole: {
    type: String,
    enum: ['BUYER', 'VENDOR', 'FORWARDER', 'ADMIN'],
    required: true
  },
  senderName: {
    type: String,
    default: ''
  },
  text: {
    type: String,
    default: ''
  },
  type: {
    type: String,
    enum: ['text', 'audio', 'image', 'file'],
    default: 'text'
  },
  audioUrl: {
    type: String,
    default: ''
  },
  audioDuration: {
    type: Number,
    default: 0
  },
  attachments: [String],
  deletedFor: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  createdAt: {
    type: Date,
    default: Date.now
  }
});

const shipmentDocumentSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },
  type: {
    type: String,
    enum: [
      'PACKING_LIST',          // Liste de colisage
      'COMMERCIAL_INVOICE',    // Facture commerciale
      'BILL_OF_LADING',        // Connaissement maritime (B/L)
      'AIR_WAYBILL',           // Lettre de transport aérien (LTA)
      'CUSTOMS_DECLARATION',   // Déclaration de douane
      'INSPECTION_PHOTO',      // Photos d'inspection
      'OTHER'
    ],
    default: 'OTHER'
  },
  url: {
    type: String,
    required: true
  },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

const shipmentFolderSchema = new mongoose.Schema({
  folderNumber: {
    type: String,
    required: true,
    unique: true
  },
  // Commande d'origine associée
  order: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Order',
    required: true
  },
  // Acteurs de la relation à trois (Section 16.4)
  buyer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    required: true
  },
  forwarder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Forwarder',
    default: null
  },
  // Si l'acheteur a choisi son propre transitaire hors plateforme (Section 16.3)
  isExternalForwarder: {
    type: Boolean,
    default: false
  },
  externalForwarderDetails: {
    companyName: String,
    contactName: String,
    phone: String,
    warehouseAddress: String,
    instructions: String
  },

  // Entrepôt de destination Chine désigné
  selectedWarehouse: {
    name: String,
    country: String,
    city: String,
    address: String,
    contactPhone: String,
    markingCode: String // ex: MKV-GZ-4920 (code de marquage unique à inscrire sur le colis)
  },

  // Mode de transport choisi
  transportMode: {
    type: String,
    enum: ['AIR_FREIGHT', 'SEA_FREIGHT', 'LAND_FREIGHT', 'EXPRESS'],
    default: 'AIR_FREIGHT'
  },
  // Décision d'acceptation du transitaire sur la demande (Section 3)
  forwarderAcceptanceStatus: {
    type: String,
    enum: ['PENDING', 'ACCEPTED', 'REJECTED', 'INFO_REQUESTED'],
    default: 'PENDING'
  },
  forwarderRejectionReason: { type: String, default: '' },
  originCountry: { type: String, default: 'Chine' },
  destinationCountry: { type: String, default: 'Cameroun' },
  requestedDate: { type: String, default: '' },
  specialInstructions: { type: String, default: '' },
  departureDate: Date,
  estimatedArrivalDate: Date,
  transportDocumentNumber: { type: String, default: '' }, // N° Connaissement B/L ou LTA AWB

  // Articles à acheminer
  items: [{
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product'
    },
    name: String,
    quantity: Number,
    price: Number,
    image: String
  }],

  // Mesures & Inspection à l'entrepôt en Chine (Section 16.4)
  estimatedWeightKg: {
    type: Number,
    default: 1.0
  },
  actualWeightKg: {
    type: Number,
    default: 0
  },
  actualDimensionsCm: {
    length: { type: Number, default: 0 },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 }
  },
  actualVolumeCbm: {
    type: Number,
    default: 0
  },
  warehousePhotos: [String], // Photos du colis physique reçu à Guangzhou/Yiwu
  warehouseReceivedAt: Date,

  // Devis et facturation du transit (Section 16.6)
  quote: {
    initialEstimate: { type: Number, default: 0 },
    finalAmount: { type: Number, default: 0 },
    currency: { type: String, default: 'XAF' },
    platformCommission: { type: Number, default: 0 },
    isAcceptedByBuyer: { type: Boolean, default: false },
    acceptedAt: Date,
    additionalFees: [{
      reason: String,
      amount: Number,
      isApproved: { type: Boolean, default: false }
    }]
  },

  // Statut du paiement des frais de transit (séquestre)
  transitPaymentStatus: {
    type: String,
    enum: ['UNPAID', 'ESCROW_HELD', 'RELEASED_TO_FORWARDER', 'REFUNDED'],
    default: 'UNPAID'
  },
  transitPaymentMethod: {
    type: String,
    default: 'momo'
  },
  transitPaymentReference: String,

  // Les Statuts du Cahier des charges (Section 16.5 & Étapes 5 à 11)
  status: {
    type: String,
    enum: [
      'WAITING_FORWARDER_CHOICE',     // En attente de choix du transitaire
      'FORWARDER_SELECTED',           // Transitaire choisi
      'QUOTE_ACCEPTED',               // Devis accepté
      'IN_TRANSIT_TO_WAREHOUSE',      // Colis en route vers l'entrepôt / prêt vendeur
      'PICKED_UP',                    // Colis récupéré par le transitaire
      'RECEIVED_AT_WAREHOUSE',        // Reçu et vérifié à l'entrepôt
      'WAITING_DEPARTURE',            // En attente d'expédition
      'PREPARING',                    // En préparation / emballage
      'SHIPPED',                      // Expédié
      'IN_TRANSIT',                   // En transit international (vol / bateau)
      'ARRIVED_DESTINATION',          // Arrivé au pays de destination
      'CUSTOMS_CLEARING',             // En cours de dédouanement
      'CUSTOMS_CLEARED',              // Dédouané / marchandise libérée
      'READY_FOR_PICKUP_OR_DELIVERY', // En attente de livraison locale / retrait
      'OUT_FOR_DELIVERY',             // En cours de livraison locale
      'DELIVERED',                    // Livré avec preuve OTP
      'COMPLETED',                    // Terminée (paiements & commissions libérés)
      'DISPUTED',                     // Litige en cours
      'CANCELLED'                     // Annulé
    ],
    default: 'FORWARDER_SELECTED'
  },

  // ÉTAPE 5 : Préparation & mise à disposition par le vendeur
  vendorPreparation: {
    availabilityConfirmed: { type: Boolean, default: false },
    conformityChecked: { type: Boolean, default: false },
    packagingConfirmed: { type: Boolean, default: false },
    weightKg: { type: Number, default: 0 },
    dimensionsCm: {
      length: { type: Number, default: 0 },
      width: { type: Number, default: 0 },
      height: { type: Number, default: 0 }
    },
    photos: [String],
    commercialInvoiceUrl: { type: String, default: '' },
    packingListUrl: { type: String, default: '' },
    readyAt: Date,
    notes: { type: String, default: '' }
  },

  // ÉTAPE 6 : Vérification et prise en charge à la réception par le transitaire
  intakeVerification: {
    orderMatchVerified: { type: Boolean, default: false },
    quantityVerified: { type: Boolean, default: false },
    packagingCondition: { type: String, enum: ['GOOD', 'MINOR_DAMAGE', 'DAMAGED', ''], default: '' },
    anomalyReported: { type: Boolean, default: false },
    anomalyNotes: { type: String, default: '' },
    shipmentReference: { type: String, default: '' },
    verifiedAt: Date
  },

  // ÉTAPE 8 : Dédouanement dans le pays de destination
  customsClearance: {
    customsMode: { type: String, enum: ['DDP', 'DAP'], default: 'DAP' },
    handlerType: { type: String, enum: ['FORWARDER', 'LICENSED_BROKER'], default: 'FORWARDER' },
    brokerName: { type: String, default: '' },
    brokerLicenseNumber: { type: String, default: '' },
    responsibilityNote: { type: String, default: '' },
    status: {
      type: String,
      enum: ['DOCUMENTS_PENDING', 'DOCUMENTS_INCOMPLETE', 'PENDING', 'IN_PROGRESS', 'IN_INSPECTION', 'TAX_PAYMENT_REQUIRED', 'CLEARED', 'RELEASED', 'CUSTOMS_BLOCKED'],
      default: 'DOCUMENTS_PENDING'
    },
    dutiesAndTaxesPaidXaf: { type: Number, default: 0 },
    taxReceiptUrl: { type: String, default: '' },
    clearedAt: Date,
    notes: { type: String, default: '' }
  },

  // ÉTAPE 9 & 10 : Livraison locale après dédouanement & preuve OTP
  localDelivery: {
    deliveryOption: { type: String, enum: ['HOME_DELIVERY', 'AGENCY_PICKUP', 'COLLECTION_POINT', ''], default: '' },
    agencyAddress: { type: String, default: '' },
    driverRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'ForwarderDriver', default: null },
    localDriverName: { type: String, default: '' },
    localDriverPhone: { type: String, default: '' },
    deliveryAgentUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    localDeliveryFeeXaf: { type: Number, default: 0 },
    estimatedDeliveryDate: String,
    dispatchedAt: Date,
    otpVerifiedAt: Date,
    otpVerifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deliveryProofPhotoUrl: { type: String, default: '' },
    signatureDataUrl: { type: String, default: '' },
    failedAttempts: [{
      reason: String,
      note: String,
      attemptedAt: { type: Date, default: Date.now }
    }]
  },

  // ÉTAPE 11 : Délai de réclamation & libération des paiements
  claimWindowEndsAt: Date,
  finalizedAt: Date,
  vendorPayoutReleased: { type: Boolean, default: false },
  forwarderPayoutReleased: { type: Boolean, default: false },

  // Numéro de suivi et transporteur international
  trackingNumber: {
    type: String,
    default: ''
  },
  trackingCarrier: {
    type: String,
    default: ''
  },
  trackingUpdates: [shipmentTrackingUpdateSchema],

  // Documents attachés au dossier
  documents: [shipmentDocumentSchema],

  // Messagerie à trois (Section 16.4)
  threePartyMessages: [threePartyMessageSchema],

  // Code de confirmation de remise colis (6 chiffres) & sécurité OTP (Section 11)
  deliveryConfirmationCode: {
    type: String,
    default: ''
  },
  otpExpiresAt: Date,
  otpAttempts: { type: Number, default: 0 },
  otpLockedUntil: Date,
  otpResentCount: { type: Number, default: 0 },
  otpValidationHistory: [{
    success: Boolean,
    attemptedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    note: String,
    timestamp: { type: Date, default: Date.now }
  }],
  deliveredAt: Date,

  // Journal d'audit sensible immuable (Section 20)
  auditTrail: [{
    action: String,
    details: String,
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorRole: String,
    timestamp: { type: Date, default: Date.now }
  }],

  // Assurance optionnelle & Acceptation entrepôt par le vendeur (Section 16.8)
  insuranceSelected: {
    type: Boolean,
    default: false
  },
  insuranceFeeXaf: {
    type: Number,
    default: 0
  },
  vendorAcceptedWarehouse: {
    type: Boolean,
    default: null // null = en attente, true = accepté, false = refusé par vendeur
  },
  vendorWarehouseDecisionNote: {
    type: String,
    default: ''
  },
  // Litige tripartite sur dossier d'expédition (Section 16.8)
  dispute: {
    isOpen: { type: Boolean, default: false },
    reason: { type: String, enum: ['LOST_PARCEL', 'DAMAGED_PARCEL', 'DELAY', 'FEE_DISPUTED', 'OTHER', ''], default: '' },
    description: { type: String, default: '' },
    openedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    openedByRole: { type: String, default: '' },
    evidenceUrls: [String],
    status: { type: String, enum: ['NONE', 'OPEN', 'RESOLVED_BUYER', 'RESOLVED_FORWARDER', 'RESOLVED_VENDOR'], default: 'NONE' },
    resolutionNote: { type: String, default: '' },
    resolvedAt: Date
  },

  // Destination finale de livraison
  destinationAddress: {
    fullName: String,
    phone: String,
    city: String,
    street: String,
    notes: String
  }
}, {
  timestamps: true
});

shipmentFolderSchema.pre('validate', function(next) {
  if (!this.folderNumber) {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rand = Math.floor(1000 + Math.random() * 9000);
    this.folderNumber = `SHP-${dateStr}-${rand}`;
  }
  if (!this.deliveryConfirmationCode) {
    this.deliveryConfirmationCode = Math.floor(100000 + Math.random() * 900000).toString();
  }
  next();
});

shipmentFolderSchema.index({ buyer: 1, status: 1 });
shipmentFolderSchema.index({ forwarder: 1, status: 1 });
shipmentFolderSchema.index({ vendor: 1, status: 1 });

module.exports = mongoose.model('ShipmentFolder', shipmentFolderSchema);
