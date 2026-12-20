const express = require('express');
const router = express.Router();
const {
  createShipmentFolder,
  getMyShipments,
  getShipmentById,
  updateWarehouseIntake,
  acceptShipmentQuote,
  updateShipmentStatus,
  vendorWarehouseDecision,
  proposeAdditionalFee,
  respondAdditionalFee,
  openShipmentDispute,
  resolveShipmentDispute,
  addThreePartyMessage,
  uploadShipmentDocument,
  confirmShipmentDelivery,
  adminGetAllShipments
} = require('../controllers/shipmentController');
const { protect, admin } = require('../middleware/auth');

// Toutes les actions de gestion de dossiers d'expédition sont protégées
router.use(protect);

router.get('/admin/all', admin, adminGetAllShipments);
router.post('/', createShipmentFolder);
router.get('/my-shipments', getMyShipments);
router.get('/:id', getShipmentById);

router.put('/:id/warehouse-intake', updateWarehouseIntake);
router.put('/:id/accept-quote', acceptShipmentQuote);
router.put('/:id/status', updateShipmentStatus);
router.put('/:id/vendor-decision', vendorWarehouseDecision);
router.post('/:id/additional-fees', proposeAdditionalFee);
router.put('/:id/additional-fees/:feeId', respondAdditionalFee);
router.post('/:id/dispute', openShipmentDispute);
router.put('/:id/dispute/resolve', admin, resolveShipmentDispute);
router.post('/:id/messages', addThreePartyMessage);
router.post('/:id/documents', uploadShipmentDocument);
router.post('/:id/confirm-delivery', confirmShipmentDelivery);

module.exports = router;
