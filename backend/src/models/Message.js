const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  conversation: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    required: true
  },
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  text: {
    type: String,
    default: ''
  },
  // Type de message
  type: {
    type: String,
    enum: ['text', 'image', 'audio', 'video', 'file', 'product_link', 'call_log', 'system'],
    default: 'text'
  },
  audioDuration: {
    type: Number,
    default: 0
  },
  // Pièce jointe (image, vocal, vidéo, document)
  attachment: {
    type: new mongoose.Schema({
      url: { type: String, default: '' },
      type: { type: String, default: '' }
    }, { _id: false }),
    default: null
  },
  // Référence produit (pour partager un produit dans le chat)
  productRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product'
  },
  // Lecture
  readBy: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  // Modération & Suppression "Uniquement pour moi"
  isDeleted: {
    type: Boolean,
    default: false
  },
  deletedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  deletedFor: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }]
}, {
  timestamps: true
});

messageSchema.index({ conversation: 1, createdAt: -1 });

module.exports = mongoose.model('Message', messageSchema);
