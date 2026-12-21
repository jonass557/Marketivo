const express = require('express');
const router = express.Router();
const {
  getCategories,
  getCategoryById,
  getCategoryBySlug,
  createCategory,
  addSubcategory,
  updateCategory,
  deleteCategory
} = require('../controllers/categoryController');
const { protect, admin, vendorOrAdmin } = require('../middleware/auth');

// Public routes
router.get('/', getCategories);
router.get('/slug/:slug', getCategoryBySlug);
router.get('/:id', getCategoryById);

// Vendeurs et Admin : création de catégories et ajout de sous-catégories (Physique & Digital)
router.post('/', protect, vendorOrAdmin, createCategory);
router.post('/:id/subcategories', protect, vendorOrAdmin, addSubcategory);

// Admin routes
router.put('/:id', protect, admin, updateCategory);
router.delete('/:id', protect, admin, deleteCategory);

module.exports = router;
