const express = require('express');
const router = express.Router();
const {
  getPublicIkeecardConfig,
  getMyVirtualCards,
  createVirtualCard,
  fetchVirtualCardDetails,
  fundVirtualCard,
  withdrawFromVirtualCard,
  freezeVirtualCard,
  payOrderWithVirtualCard,
  payPlanWithVirtualCard,
  payShipmentWithVirtualCard,
  ikeecardWebhook,
  adminGetAllVirtualCards
} = require('../controllers/ikeecardController');
const { protect, admin } = require('../middleware/auth');

// Public config & webhook
router.get('/config', getPublicIkeecardConfig);
router.post('/webhook', ikeecardWebhook);

// Admin overview
router.get('/admin/all', protect, admin, adminGetAllVirtualCards);

// User card management & system-wide payments
router.get('/my-cards', protect, getMyVirtualCards);
router.post('/create', protect, createVirtualCard);
router.post('/pay-order', protect, payOrderWithVirtualCard);
router.post('/pay-plan', protect, payPlanWithVirtualCard);
router.post('/pay-shipment', protect, payShipmentWithVirtualCard);
router.post('/:id/details', protect, fetchVirtualCardDetails);
router.post('/:id/fund', protect, fundVirtualCard);
router.post('/:id/withdraw', protect, withdrawFromVirtualCard);
router.post('/:id/freeze', protect, freezeVirtualCard);

module.exports = router;
