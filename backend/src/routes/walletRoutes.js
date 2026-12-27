const express = require('express');
const router = express.Router();
const { protect, admin, vendor, forwarder, deliveryAgent } = require('../middleware/auth');
const {
  getActiveFeeRules,
  previewWithdrawalFee,
  getAllFeeRulesAdmin,
  createFeeRule,
  updateFeeRule,
  deleteFeeRule,
  getVendorWallet,
  requestVendorWithdrawal,
  getForwarderWallet,
  requestForwarderWithdrawal,
  getDriverWallet,
  requestDriverWithdrawal,
  getAdminWallet,
  adminWithdraw,
  adminProcessWithdrawal
} = require('../controllers/walletController');

// Règles actives & simulation
router.get('/fee-rules/active', protect, getActiveFeeRules);
router.post('/fee-preview', protect, previewWithdrawalFee);

// Portefeuille Vendeur
router.get('/vendor', protect, vendor, getVendorWallet);
router.post('/vendor/withdraw', protect, vendor, requestVendorWithdrawal);

// Portefeuille Transitaire (Section 16.6)
router.get('/forwarder', protect, forwarder, getForwarderWallet);
router.post('/forwarder/withdraw', protect, forwarder, requestForwarderWithdrawal);

// Portefeuille Livreur Local
router.get('/driver', protect, deliveryAgent, getDriverWallet);
router.post('/driver/withdraw', protect, deliveryAgent, requestDriverWithdrawal);

// Portefeuille Admin & CRUD pourcentages de retrait
router.get('/admin', protect, admin, getAdminWallet);
router.post('/admin/withdraw', protect, admin, adminWithdraw);
router.put('/admin/withdrawals/:id', protect, admin, adminProcessWithdrawal);
router.get('/admin/fee-rules', protect, admin, getAllFeeRulesAdmin);
router.post('/admin/fee-rules', protect, admin, createFeeRule);
router.put('/admin/fee-rules/:id', protect, admin, updateFeeRule);
router.delete('/admin/fee-rules/:id', protect, admin, deleteFeeRule);

module.exports = router;
