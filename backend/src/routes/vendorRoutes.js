const express = require('express');
const router = express.Router();
const {
  registerVendor,
  getMyVendorProfile,
  updateVendorProfile,
  getVendorShop,
  getVendorShopByDomain,
  getVendors,
  getTopVendors,
  getVendorStats,
  getVendorOrders,
  getAllVendorsAdmin,
  updateVendorStatus,
  updateVendorCommission,
  updateVendorSalesCap,
  submitKYC,
  getKYCStatus,
  adminUpdateKYC,
  getMyShops,
  createAdditionalShop,
  switchActiveShop,
  updateCustomDomain,
  verifyCustomDomain
} = require('../controllers/vendorController');
const { protect, admin, vendor } = require('../middleware/auth');

// Routes publiques
router.post('/register', registerVendor);
router.get('/', getVendors);
router.get('/top', getTopVendors);
router.get('/shop/:slug', getVendorShop);
router.get('/by-domain/:domain', getVendorShopByDomain);

// Routes vendeur (protégées)
router.get('/shops', protect, vendor, getMyShops);
router.post('/shops', protect, vendor, createAdditionalShop);
router.put('/shops/:id/switch', protect, vendor, switchActiveShop);
router.put('/me/domain', protect, vendor, updateCustomDomain);
router.post('/me/domain/verify', protect, vendor, verifyCustomDomain);
router.get('/me', protect, vendor, getMyVendorProfile);
router.put('/me', protect, vendor, updateVendorProfile);
router.get('/me/stats', protect, vendor, getVendorStats);
router.get('/me/orders', protect, vendor, getVendorOrders);
router.post('/kyc', protect, vendor, submitKYC);
router.get('/kyc', protect, vendor, getKYCStatus);

// Routes admin
router.get('/admin/all', protect, admin, getAllVendorsAdmin);
router.put('/admin/:id/status', protect, admin, updateVendorStatus);
router.put('/admin/:id/commission', protect, admin, updateVendorCommission);
router.put('/admin/:id/sales-cap', protect, admin, updateVendorSalesCap);
router.put('/admin/:id/kyc', protect, admin, adminUpdateKYC);

module.exports = router;
