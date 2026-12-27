const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/auth');
const {
  getUsers,
  getUserById,
  updateUserRole,
  toggleBanUser,
  deleteUser,
  getUserStats,
  getProfile,
  updateProfile,
  verifyCountryChange,
  updatePassword
} = require('../controllers/userController');

// Routes utilisateur connecté
router.get('/profile', protect, getProfile);
router.put('/profile', protect, updateProfile);
router.post('/verify-country-change', protect, verifyCountryChange);
router.put('/password', protect, updatePassword);

// Routes admin
router.get('/', protect, admin, getUsers);
router.get('/stats', protect, admin, getUserStats);
router.get('/:id', protect, admin, getUserById);

// Gestion des rôles, bannissement et suppression (admin uniquement)
router.put('/:id/role', protect, admin, updateUserRole);
router.put('/:id/ban', protect, admin, toggleBanUser);
router.delete('/:id', protect, admin, deleteUser);

module.exports = router;
