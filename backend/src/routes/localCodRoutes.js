const express = require('express');
const router = express.Router();
const {
  getVendorLocalOrders,
  vendorRespondLocalOrder,
  vendorPrepareLocalOrder,
  getLocalDriverCandidates,
  assignLocalDriver,
  getVendorOwnDrivers,
  createVendorOwnDriver,
  getDriverLocalDashboard,
  driverRespondMission,
  driverConfirmPickup,
  driverUpdateTransitStatus,
  driverInitiateCodMomo,
  driverResendCodOtp,
  driverCollectAndDeliver,
  driverFailDelivery,
  driverDeclareRemittance,
  getBuyerLocalOrders,
  cancelBuyerLocalOrder,
  rateBuyerLocalOrder,
  adminGetLocalCodOverview,
  adminUpdateLocalDriver,
  adminSetVendorCodCircuit,
  adminConfirmCodRemittance,
  adminUpdateLocalCodSettings
} = require('../controllers/localCodController');
const { protect, vendor, vendorOrAdmin, deliveryAgent, admin } = require('../middleware/auth');

// Acheteur (Mes commandes locales)
router.get('/buyer/orders', protect, getBuyerLocalOrders);
router.put('/buyer/orders/:id/cancel', protect, cancelBuyerLocalOrder);
router.post('/buyer/orders/:id/rate', protect, rateBuyerLocalOrder);

// Vendeur (Commandes locales, préparation, livreurs internes, affectation)
router.get('/vendor/orders', protect, vendor, getVendorLocalOrders);
router.put('/vendor/orders/:id/respond', protect, vendor, vendorRespondLocalOrder);
router.put('/vendor/orders/:id/prepare', protect, vendor, vendorPrepareLocalOrder);
router.get('/vendor/drivers', protect, vendor, getVendorOwnDrivers);
router.post('/vendor/drivers', protect, vendor, createVendorOwnDriver);

// Candidats livreurs & Attribution (Vendeur ou Admin)
router.get('/drivers/candidates', protect, vendorOrAdmin, getLocalDriverCandidates);
router.post('/orders/:id/assign-driver', protect, vendorOrAdmin, assignLocalDriver);

// Espace Livreur (Strictement isolé aux missions attribuées)
router.get('/driver/dashboard', protect, deliveryAgent, getDriverLocalDashboard);
router.put('/driver/missions/:id/respond', protect, deliveryAgent, driverRespondMission);
router.put('/driver/missions/:id/pickup', protect, deliveryAgent, driverConfirmPickup);
router.put('/driver/missions/:id/status', protect, deliveryAgent, driverUpdateTransitStatus);
router.post('/driver/missions/:id/initiate-momo', protect, deliveryAgent, driverInitiateCodMomo);
router.post('/driver/missions/:id/otp/resend', protect, driverResendCodOtp);
router.post('/driver/missions/:id/collect-and-deliver', protect, deliveryAgent, driverCollectAndDeliver);
router.post('/driver/missions/:id/fail', protect, deliveryAgent, driverFailDelivery);
router.post('/driver/remit', protect, deliveryAgent, driverDeclareRemittance);

// Espace Administrateur COD Local
router.get('/admin/overview', protect, admin, adminGetLocalCodOverview);
router.put('/admin/drivers/:userId', protect, admin, adminUpdateLocalDriver);
router.put('/admin/vendors/:vendorId/circuit', protect, admin, adminSetVendorCodCircuit);
router.put('/admin/orders/:id/confirm-remittance', protect, admin, adminConfirmCodRemittance);
router.put('/admin/settings', protect, admin, adminUpdateLocalCodSettings);

module.exports = router;
