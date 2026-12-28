const express = require('express');
const router = express.Router();
const {
  getForwarders,
  getForwarderById,
  getMyForwarderProfile,
  registerForwarder,
  updateForwarderProfile,
  addForwarderReview,
  adminGetForwarders,
  adminCreateForwarder,
  adminUpdateForwarder,
  adminUpdateForwarderStatus,
  adminDeleteForwarder
} = require('../controllers/forwarderController');
const { protect, admin, forwarder } = require('../middleware/auth');

// Routes protégées spécifiques (AVANT /:id pour éviter toute collision)
router.post('/register', protect, registerForwarder);
router.get('/my-profile', protect, forwarder, getMyForwarderProfile);
router.put('/my-profile', protect, forwarder, updateForwarderProfile);

// Admin (AVANT /:id)
router.get('/admin/all', protect, admin, adminGetForwarders);
router.post('/admin/create', protect, admin, adminCreateForwarder);
router.put('/admin/:id/status', protect, admin, adminUpdateForwarderStatus);
router.put('/admin/:id', protect, admin, adminUpdateForwarder);
router.delete('/admin/:id', protect, admin, adminDeleteForwarder);

// Public & Avis
router.get('/', getForwarders);
router.post('/:id/reviews', protect, addForwarderReview);
router.get('/:id', getForwarderById);

module.exports = router;
