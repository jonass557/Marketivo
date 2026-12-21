const mongoose = require('mongoose');

const forwarderDriverSchema = new mongoose.Schema({
  forwarder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Forwarder',
    required: true,
    index: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  fullName: { type: String, required: true, trim: true },
  email: { type: String, default: '', lowercase: true, trim: true },
  photo: { type: String, default: '' },
  phone: { type: String, required: true, trim: true },
  idDocumentNumber: { type: String, default: '' },
  idDocumentUrl: { type: String, default: '' },
  city: { type: String, required: true, trim: true },
  vehicleType: {
    type: String,
    enum: ['MOTO', 'VOITURE', 'CAMIONNETTE', 'VELO', 'AUTRE'],
    default: 'MOTO'
  },
  address: { type: String, default: '' },
  isActive: { type: Boolean, default: true },
  totalAssigned: { type: Number, default: 0 },
  totalDelivered: { type: Number, default: 0 },
  failedAttemptsCount: { type: Number, default: 0 }
}, {
  timestamps: true
});

module.exports = mongoose.model('ForwarderDriver', forwarderDriverSchema);
