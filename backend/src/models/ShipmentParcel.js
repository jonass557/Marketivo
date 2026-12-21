const mongoose = require('mongoose');

const parcelMovementSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['IN', 'MOVE', 'OUT', 'ANOMALY', 'CONSOLIDATE'],
    required: true
  },
  warehouseName: { type: String, default: '' },
  location: { type: String, default: '' },
  note: { type: String, default: '' },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  timestamp: { type: Date, default: Date.now }
});

const shipmentParcelSchema = new mongoose.Schema({
  parcelCode: {
    type: String,
    unique: true
  },
  forwarder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Forwarder',
    required: true,
    index: true
  },
  shipment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ShipmentFolder',
    default: null,
    index: true
  },
  order: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Order',
    default: null
  },
  buyer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    default: null
  },
  warehouseId: { type: String, default: '' },
  warehouseName: { type: String, default: '' },
  storageLocation: { type: String, default: 'Zone A' },

  description: { type: String, required: true, trim: true },
  quantity: { type: Number, default: 1, min: 1 },
  actualWeightKg: { type: Number, default: 0 },
  dimensionsCm: {
    length: { type: Number, default: 0 },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 }
  },
  photos: [String],
  packagingCondition: {
    type: String,
    enum: ['GOOD', 'MINOR_DAMAGE', 'DAMAGED'],
    default: 'GOOD'
  },
  anomalyReported: { type: Boolean, default: false },
  anomalyNotes: { type: String, default: '' },
  observations: { type: String, default: '' },

  consolidationGroupId: { type: String, default: '' },
  consolidatedParcelIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ShipmentParcel' }],

  status: {
    type: String,
    enum: ['EXPECTED', 'IN_WAREHOUSE', 'CONSOLIDATED', 'IN_TRANSIT', 'ARRIVED', 'DELIVERED', 'DAMAGED', 'MISSING'],
    default: 'IN_WAREHOUSE',
    index: true
  },
  receivedAt: { type: Date, default: Date.now },
  dispatchedAt: Date,

  movements: [parcelMovementSchema],
  history: [{
    action: String,
    note: String,
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    timestamp: { type: Date, default: Date.now }
  }]
}, {
  timestamps: true
});

shipmentParcelSchema.pre('validate', function(next) {
  if (!this.parcelCode) {
    const rand = Math.floor(1000 + Math.random() * 9000);
    this.parcelCode = `PKG-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${rand}`;
  }
  next();
});

module.exports = mongoose.model('ShipmentParcel', shipmentParcelSchema);
