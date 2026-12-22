const express = require('express');
const multer = require('multer');
const router = express.Router();
const { uploadFile } = require('../controllers/uploadController');
const uploadDoc = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const {
  getVendorLocalOrders,
  vendorRespondLocalOrder,
  vendorPrepareLocalOrder,
  getLocalDriverCandidates,
  assignLocalDriver,
  getVendorOwnDrivers,
  createVendorOwnDriver,
  getDriverRegistrationMeta,
  registerDeliveryDriver,
  getDriverLocalDashboard,
  driverRespondMission,
  driverConfirmPickup,
  driverUpdateTransitStatus,
  driverInitiateCodMomo,
  driverRecordCodPayment,
  driverResendCodOtp,
  driverCollectAndDeliver,
  driverFailDelivery,
  driverConfirmReturnToVendor,
  driverDeclareRemittance,
  driverUpdateProfileAndSettings,
  driverUpdateLocation,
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

// Inscription publique livreur (Indépendant ou Rattaché boutique)
router.get('/drivers/registration-meta', getDriverRegistrationMeta);
router.post('/drivers/upload-doc', uploadDoc.single('file'), uploadFile);
router.post('/drivers/register', registerDeliveryDriver);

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
router.put('/driver/profile', protect, deliveryAgent, driverUpdateProfileAndSettings);
router.put('/driver/missions/:id/respond', protect, deliveryAgent, driverRespondMission);
router.put('/driver/missions/:id/pickup', protect, deliveryAgent, driverConfirmPickup);
router.put('/driver/missions/:id/status', protect, deliveryAgent, driverUpdateTransitStatus);
router.put('/driver/missions/:id/location', protect, deliveryAgent, driverUpdateLocation);
router.post('/driver/missions/:id/initiate-momo', protect, deliveryAgent, driverInitiateCodMomo);
router.post('/driver/missions/:id/record-payment', protect, deliveryAgent, driverRecordCodPayment);
router.post('/driver/missions/:id/otp/resend', protect, driverResendCodOtp);
router.post('/driver/missions/:id/collect-and-deliver', protect, deliveryAgent, driverCollectAndDeliver);
router.post('/driver/missions/:id/fail', protect, deliveryAgent, driverFailDelivery);
router.post('/driver/missions/:id/confirm-return', protect, deliveryAgent, driverConfirmReturnToVendor);
router.post('/driver/remit', protect, deliveryAgent, driverDeclareRemittance);

// Espace Administrateur COD Local
router.get('/admin/overview', protect, admin, adminGetLocalCodOverview);
router.put('/admin/drivers/:userId', protect, admin, adminUpdateLocalDriver);
router.put('/admin/vendors/:vendorId/circuit', protect, admin, adminSetVendorCodCircuit);
router.put('/admin/orders/:id/confirm-remittance', protect, admin, adminConfirmCodRemittance);
router.put('/admin/settings', protect, admin, adminUpdateLocalCodSettings);

module.exports = router;
