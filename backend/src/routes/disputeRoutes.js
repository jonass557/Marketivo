const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/auth');
const {
  createDispute,
  getMyDisputes,
  getAllDisputes,
  resolveDispute,
  updateDisputeStatus
} = require('../controllers/disputeController');

router.post('/', protect, createDispute);
router.get('/my-disputes', protect, getMyDisputes);

router.get('/', protect, admin, getAllDisputes);
router.put('/:id/resolve', protect, admin, resolveDispute);
router.put('/:id/status', protect, admin, updateDisputeStatus);

module.exports = router;
