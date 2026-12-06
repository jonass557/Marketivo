const mongoose = require('mongoose');

const adminWalletSchema = new mongoose.Schema({
  _id: {
    type: String,
    default: 'main'
  },
  balance: {
    type: Number,
    default: 0
  },
  subscriptionsRevenue: {
    type: Number,
    default: 0
  },
  withdrawalFeesRevenue: {
    type: Number,
    default: 0
  },
  commissionsRevenue: {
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
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('AdminWallet', adminWalletSchema);
