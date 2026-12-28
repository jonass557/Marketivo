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
    enum: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'IN_TRANSIT', 'CUSTOMS_CLEARANCE', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'RETURNED'],
    default: 'PENDING'
  },
  escrowStatus: {
    type: String,
    enum: ['HELD', 'DISPUTED', 'RELEASED', 'REFUNDED'],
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

  // Statuts de livraison conformes au Cahier des Charges (International & COD Local Section 18)
  status: {
    type: String,
    enum: [
      'PENDING',
      'AWAITING_VENDOR_CONFIRMATION',
      'CONFIRMED',
      'PREPARING',
      'READY_FOR_DELIVERY',
      'AWAITING_DRIVER_ASSIGNMENT',
      'DRIVER_ASSIGNED',
      'DRIVER_ACCEPTED',
      'EN_ROUTE_TO_VENDOR',
      'ARRIVED_AT_VENDOR',
      'PICKED_UP',
      'PROCESSING',
      'SHIPPED',
      'IN_TRANSIT',
      'CUSTOMS_CLEARANCE',
      'OUT_FOR_DELIVERY',
      'DRIVER_ARRIVED',
      'PAYMENT_PENDING',
      'PAYMENT_DECLARED',
      'PAYMENT_VERIFIED',
      'DELIVERED_PAID',
      'DELIVERED',
      'DELIVERY_FAILED',
      'RETURN_REQUESTED',
      'RETURNING_TO_VENDOR',
      'RETURN_CONFIRMED',
      'RETURNED_TO_VENDOR',
      'COMPLETED',
      'DISPUTED',
      'CANCELLED',
      'REFUSED',
      'RETURNED'
    ],
    default: 'PENDING'
  },
  // Distinction explicite du parcours commande : LOCAL (Acheteur-Vendeur-Livreur) vs INTERNATIONAL (Acheteur-Vendeur-Transitaire) vs DIGITAL
  orderScope: {
    type: String,
    enum: ['LOCAL', 'INTERNATIONAL', 'DIGITAL'],
    default: 'LOCAL',
    index: true
  },
  originCountry: { type: String, default: 'Cameroun' },
  postalCode: { type: String, default: '' },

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
    proofUrl: { type: String, default: '' },
    actorRole: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now }
  }],

  // Ventilation transparente des coûts internationaux (Étape 3)
  internationalBreakdown: {
    itemsSubtotal: { type: Number, default: 0 },
    internationalShippingFee: { type: Number, default: 0 },
    forwarderFeeNet: { type: Number, default: 0 },
    platformTransitCommission: { type: Number, default: 0 },
    forwarderCarrierFeeXaf: { type: Number, default: 0 },
    forwarderCustomsFeeXaf: { type: Number, default: 0 },
    selectedGoodsType: { type: String, default: '' },
    estimatedCustomsFee: { type: Number, default: 0 },
    localDeliveryFee: { type: Number, default: 0 },
    insuranceFee: { type: Number, default: 0 },
    serviceFee: { type: Number, default: 0 },
    customsDueAtArrivalNote: { type: String, default: '' }
  },
  forwarderWalletCredited: { type: Boolean, default: false },
  forwarder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Forwarder',
    default: null
  },
  shipmentFolder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ShipmentFolder',
    default: null
  },
  localDeliveryAgent: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },

  // Système de Séquestre & Délai de réclamation (Escrow - Étapes 10, 11 & 12)
  escrowStatus: {
    type: String,
    enum: ['HELD', 'DISPUTED', 'RELEASED', 'REFUNDED'],
    default: 'HELD'
  },
  escrowReleaseDate: Date,
  claimWindowEndsAt: Date,
  completedAt: Date,
  payoutFrozen: { type: Boolean, default: false },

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
  quarter: { type: String, default: '' },
  addressDirections: { type: String, default: '' },
  otherFees: { type: Number, default: 0 },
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
  },

  // Workflow complet Commande Locale COD (Sections 2 à 24 Livreur & COD Local)
  localCod: {
    isCod: { type: Boolean, default: false },
    deliveryType: {
      type: String,
      enum: ['HOME', 'AGENCY', 'PICKUP_POINT'],
      default: 'HOME'
    },
    estimatedDistanceKm: { type: Number, default: 0 },
    estimatedDurationMin: { type: Number, default: 0 },
    vendorDecision: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'REFUSED', 'INFO_REQUESTED'],
      default: 'PENDING'
    },
    vendorDecisionNote: { type: String, default: '' },
    vendorDecisionAt: Date,
    stockVerified: { type: Boolean, default: false },
    stockDeducted: { type: Boolean, default: false },
    preparation: {
      productVerified: { type: Boolean, default: false },
      qtyVerified: { type: Boolean, default: false },
      conditionChecked: { type: Boolean, default: false },
      packagingConfirmed: { type: Boolean, default: false },
      photos: { type: [String], default: [] },
      notes: { type: String, default: '' },
      readyAt: Date
    },
    assignmentMode: {
      type: String,
      enum: ['', 'AUTO', 'VENDOR_MANUAL', 'ADMIN_MANUAL', 'VENDOR_DRIVER'],
      default: ''
    },
    driverAssignedAt: Date,
    driverExpiresAt: Date,
    driverResponseStatus: {
      type: String,
      enum: ['NONE', 'PENDING', 'ACCEPTED', 'DECLINED', 'TIMED_OUT'],
      default: 'NONE'
    },
    declinedDrivers: [{
      driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      reason: String,
      at: { type: Date, default: Date.now }
    }],
    pickupVerification: {
      verifiedOrderRef: { type: Boolean, default: false },
      verifiedRecipient: { type: Boolean, default: false },
      parcelCount: { type: Number, default: 1 },
      packagingState: { type: String, enum: ['GOOD', 'MINOR_DAMAGE', 'DAMAGED', ''], default: '' },
      orderMatchVerified: { type: Boolean, default: false },
      photoUrl: { type: String, default: '' },
      observation: { type: String, default: '' },
      anomaly: { type: String, default: '' },
      arrivedAtVendorAt: Date,
      pickedUpAt: Date
    },
    driverProofOfDelivery: {
      photoUrl: { type: String, default: '' },
      observation: { type: String, default: '' },
      recipientConfirmed: { type: Boolean, default: false },
      deliveryType: { type: String, enum: ['HOME', 'AGENCY', 'PICKUP_POINT', ''], default: 'HOME' },
      arrivedAtBuyerAt: Date,
      deliveredAt: Date
    },
    driverLocation: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      updatedAt: Date,
      authorized: { type: Boolean, default: false }
    },
    otpSecurity: {
      attempts: { type: Number, default: 0 },
      lockedUntil: Date,
      resentCount: { type: Number, default: 0 },
      expiresAt: Date,
      validationHistory: [{
        attemptedAt: { type: Date, default: Date.now },
        success: Boolean,
        actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        note: String
      }]
    },
    codSettlement: {
      expectedAmountXaf: { type: Number, default: 0 },
      itemsAmountXaf: { type: Number, default: 0 },
      deliveryFeeXaf: { type: Number, default: 0 },
      commissionAmountXaf: { type: Number, default: 0 },
      driverFeeXaf: { type: Number, default: 0 },
      driverBonusXaf: { type: Number, default: 0 },
      driverCommissionXaf: { type: Number, default: 0 },
      netDriverEarningXaf: { type: Number, default: 0 },
      driverPayoutStatus: {
        type: String,
        enum: ['PENDING_VALIDATION', 'AVAILABLE', 'PAID'],
        default: 'PENDING_VALIDATION'
      },
      driverPaidAt: Date,
      driverPayoutCredited: { type: Boolean, default: false },
      netVendorAmountXaf: { type: Number, default: 0 },
      collectedAmountXaf: { type: Number, default: 0 },
      paymentChannel: {
        type: String,
        enum: ['', 'CASH', 'MTN_MOMO', 'ORANGE_MONEY', 'OTHER', 'PREPAID_ONLINE'],
        default: ''
      },
      transactionRef: { type: String, default: '' },
      ikeepayVerified: { type: Boolean, default: false },
      collectedAt: Date,
      collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      collectionObservation: { type: String, default: '' },
      circuit: {
        type: String,
        enum: ['MARKETPLACE_ESCROW', 'DIRECT_TO_VENDOR'],
        default: 'MARKETPLACE_ESCROW'
      },
      remittanceStatus: {
        type: String,
        enum: ['NOT_COLLECTED', 'COLLECTED_PENDING_REMITTANCE', 'DECLARED_REMITTED', 'SETTLED'],
        default: 'NOT_COLLECTED'
      },
      driverRemittedAmountXaf: { type: Number, default: 0 },
      driverRemittedAt: Date,
      driverRemittanceRef: { type: String, default: '' },
      driverRemittanceProofUrl: { type: String, default: '' },
      cashDiscrepancyXaf: { type: Number, default: 0 },
      remittanceConfirmedByAdmin: { type: Boolean, default: false },
      remittanceConfirmedByRole: { type: String, default: '' },
      remittanceConfirmedAt: Date,
      vendorCreditedXaf: { type: Number, default: 0 },
      vendorCreditedAt: Date
    },
    failedAttempts: [{
      reason: String,
      observation: String,
      photoUrl: { type: String, default: '' },
      at: { type: Date, default: Date.now },
      actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      nextRetryScheduled: String
    }],
    returnInfo: {
      isReturned: { type: Boolean, default: false },
      returnStatus: {
        type: String,
        enum: ['NONE', 'RETURN_REQUESTED', 'RETURNING_TO_VENDOR', 'RETURN_CONFIRMED'],
        default: 'NONE'
      },
      reason: { type: String, default: '' },
      returnFeeXaf: { type: Number, default: 0 },
      returnConfirmedPhotoUrl: { type: String, default: '' },
      returnObservation: { type: String, default: '' },
      returnedAt: Date
    },
    ratings: {
      vendorRating: { type: Number, min: 1, max: 5, default: null },
      vendorComment: { type: String, default: '' },
      vendorRatedAt: Date,
      driverRating: { type: Number, min: 1, max: 5, default: null },
      driverComment: { type: String, default: '' },
      driverRatedAt: Date
    },
    auditLog: [{
      status: String,
      action: String,
      actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      actorRole: String,
      note: String,
      timestamp: { type: Date, default: Date.now }
    }]
  }
}, {
  timestamps: true
});

orderSchema.index({ orderNumber: 1 });
orderSchema.index({ 'items.vendor': 1 });
orderSchema.index({ deliveryCode: 1 });
orderSchema.index({ status: 1 });

module.exports = mongoose.model('Order', orderSchema);
