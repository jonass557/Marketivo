const express = require('express');
const router = express.Router();
const {
  createShipmentFolder,
  getMyShipments,
  getShipmentById,
  vendorMarkGoodsReady,
  updateWarehouseIntake,
  acceptShipmentQuote,
  updateShipmentStatus,
  updateCustomsClearance,
  arrangeLocalDelivery,
  vendorWarehouseDecision,
  proposeAdditionalFee,
  respondAdditionalFee,
  openShipmentDispute,
  resolveShipmentDispute,
  addThreePartyMessage,
  deleteThreePartyMessageForMe,
  uploadShipmentDocument,
  confirmShipmentDelivery,
  resendShipmentOtp,
  recordFailedDeliveryAttempt,
  finalizeShipmentAndRelease,
  adminGetAllShipments
} = require('../controllers/shipmentController');
const { protect, admin } = require('../middleware/auth');

// Toutes les actions de gestion de dossiers d'expédition sont protégées
router.use(protect);

router.get('/admin/all', admin, adminGetAllShipments);
router.post('/', createShipmentFolder);
router.get('/my-shipments', getMyShipments);
router.get('/:id', getShipmentById);

router.put('/:id/vendor-ready', vendorMarkGoodsReady);
router.put('/:id/warehouse-intake', updateWarehouseIntake);
router.put('/:id/accept-quote', acceptShipmentQuote);
router.put('/:id/status', updateShipmentStatus);
router.put('/:id/customs', updateCustomsClearance);
router.put('/:id/local-delivery', arrangeLocalDelivery);
router.put('/:id/vendor-decision', vendorWarehouseDecision);
router.post('/:id/additional-fees', proposeAdditionalFee);
router.put('/:id/additional-fees/:feeId', respondAdditionalFee);
router.post('/:id/dispute', openShipmentDispute);
router.put('/:id/dispute/resolve', admin, resolveShipmentDispute);
router.post('/:id/messages', addThreePartyMessage);
router.delete('/:id/messages/:msgId', deleteThreePartyMessageForMe);
router.post('/:id/documents', uploadShipmentDocument);
router.post('/:id/confirm-delivery', confirmShipmentDelivery);
router.post('/:id/otp/resend', resendShipmentOtp);
router.post('/:id/delivery-attempt', recordFailedDeliveryAttempt);
router.post('/:id/finalize', finalizeShipmentAndRelease);

module.exports = router;
