const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/auth');
const {
  createDispute,
  getMyDisputes,
  getAllDisputes,
  resolveDispute,
  updateDisputeStatus,
  addDisputeMessage,
  createFraudReport,
  getFraudReportsAdmin,
  updateFraudReportAdmin
} = require('../controllers/disputeController');

router.post('/', protect, createDispute);
router.get('/my-disputes', protect, getMyDisputes);
router.post('/fraud-report', protect, createFraudReport);
router.post('/:id/messages', protect, addDisputeMessage);

router.get('/fraud-reports', protect, admin, getFraudReportsAdmin);
router.put('/fraud-reports/:id', protect, admin, updateFraudReportAdmin);
router.get('/', protect, admin, getAllDisputes);
router.put('/:id/resolve', protect, admin, resolveDispute);
router.put('/:id/status', protect, admin, updateDisputeStatus);

module.exports = router;
