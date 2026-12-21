const mongoose = require('mongoose');

const disputeSchema = new mongoose.Schema({
  order: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Order',
    required: true,
    index: true
  },
  shipmentFolder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ShipmentFolder',
    default: null,
    index: true
  },
  buyer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    required: true,
    index: true
  },
  forwarder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Forwarder',
    default: null
  },
  openedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  openedByRole: {
    type: String,
    enum: ['BUYER', 'VENDOR', 'FORWARDER', 'DELIVERY_AGENT', 'ADMIN'],
    default: 'BUYER'
  },
  payoutFrozen: {
    type: Boolean,
    default: true
  },
  reason: {
    type: String,
    enum: [
      'ITEM_NOT_RECEIVED',
      'ITEM_DEFECTIVE',
      'NOT_AS_DESCRIBED',
      'DIGITAL_ACCESS_ISSUE',
      'WRONG_ITEM',
      'SELLER_UNRESPONSIVE',
      'DAMAGED_PARCEL',
      'LOST_PARCEL',
      'DELIVERY_DELAY',
      'UNANNOUNCED_FEES',
      'OTHER'
    ],
    required: true
  },
  description: {
    type: String,
    required: true,
    trim: true
  },
  attachments: [{
    type: String
  }],
  evidencePhotos: [{
    type: String
  }],
  mediationMessages: [{
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    senderRole: { type: String, enum: ['BUYER', 'VENDOR', 'FORWARDER', 'DELIVERY_AGENT', 'ADMIN', 'SUPPORT'], default: 'BUYER' },
    senderName: String,
    text: String,
    attachments: [String],
    createdAt: { type: Date, default: Date.now }
  }],
  isCrossBorder: {
    type: Boolean,
    default: false
  },
  returnPolicyApplied: {
    type: String,
    default: 'Politique internationale : retour/remboursement sous 14 jours si non reçu ou non conforme.'
  },
  status: {
    type: String,
    enum: [
      'OPEN',
      'UNDER_REVIEW',
      'RESOLVED_BUYER_REFUNDED',
      'RESOLVED_VENDOR_PAID',
      'REJECTED',
      'CANCELLED'
    ],
    default: 'OPEN',
    index: true
  },
  resolution: {
    decision: {
      type: String,
      enum: ['REFUND_FULL', 'REFUND_PARTIAL', 'RELEASE_FUNDS', 'DISMISSED'],
      default: null
    },
    refundAmount: {
      type: Number,
      default: 0
    },
    note: {
      type: String,
      default: ''
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    resolvedAt: Date
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Dispute', disputeSchema);
