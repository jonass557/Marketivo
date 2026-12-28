const express = require('express');
const router = express.Router();
const {
  getWorkspaceOverview,
  getShippingRequests,
  respondToShippingRequest,
  getForwarderQuotes,
  getShipmentQuotes,
  createOrSendQuote,
  updateQuote,
  deleteQuote,
  respondToQuote,
  getParcels,
  createParcel,
  updateParcel,
  consolidateParcels,
  saveWarehouse,
  deleteWarehouse,
  configureInternationalTransport,
  syncCarrierTracking,
  getDrivers,
  createDriver,
  updateDriver,
  getMessagingContacts,
  getWorkspaceFinances,
  getWorkspaceReports,
  updateSecurityAndSettings,
  getAuditLogs
} = require('../controllers/forwarderWorkspaceController');
const { protect, forwarder } = require('../middleware/auth');

router.use(protect);

// Routes accessibles aussi aux acheteurs/vendeurs concernés (réponse et consultation de devis)
router.get('/quotes/shipment/:shipmentId', getShipmentQuotes);
router.put('/quotes/:quoteId/respond', respondToQuote);

// Toutes les routes ci-dessous requièrent un profil Transitaire (ou Admin)
router.get('/overview', forwarder, getWorkspaceOverview);

router.get('/requests', forwarder, getShippingRequests);
router.put('/requests/:id/respond', forwarder, respondToShippingRequest);

router.get('/quotes', forwarder, getForwarderQuotes);
router.post('/quotes', forwarder, createOrSendQuote);
router.put('/quotes/:quoteId', forwarder, updateQuote);
router.delete('/quotes/:quoteId', forwarder, deleteQuote);

router.get('/parcels', forwarder, getParcels);
router.post('/parcels', forwarder, createParcel);
router.put('/parcels/:parcelId', forwarder, updateParcel);
router.post('/parcels/consolidate', forwarder, consolidateParcels);

router.post('/warehouses', forwarder, saveWarehouse);
router.delete('/warehouses/:index', forwarder, deleteWarehouse);

router.put('/transport', forwarder, configureInternationalTransport);
router.post('/transport/:shipmentId/sync', forwarder, syncCarrierTracking);

router.get('/drivers', forwarder, getDrivers);
router.post('/drivers', forwarder, createDriver);
router.put('/drivers/:driverId', forwarder, updateDriver);

router.get('/contacts', forwarder, getMessagingContacts);
router.get('/finances', forwarder, getWorkspaceFinances);
router.get('/reports', forwarder, getWorkspaceReports);
router.put('/settings', forwarder, updateSecurityAndSettings);
router.get('/audit-logs', forwarder, getAuditLogs);

module.exports = router;
