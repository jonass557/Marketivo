const express = require('express');
const router = express.Router();
const {
  validateCoupon,
  getProductCoupons,
  getCoupons,
  createCoupon,
  deleteCoupon
} = require('../controllers/couponController');
const { protect, optionalProtect } = require('../middleware/auth');

// Routes publiques : validation & liste des codes promo actifs d'un produit
router.post('/validate', optionalProtect, validateCoupon);
router.get('/product/:productId', getProductCoupons);

// Routes protégées pour gestion (Admin & Vendeurs)
router.get('/', protect, getCoupons);
router.post('/', protect, createCoupon);
router.delete('/:id', protect, deleteCoupon);

module.exports = router;
