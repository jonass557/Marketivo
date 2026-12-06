const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/auth');
const {
  getPublicPages,
  getAllPagesAdmin,
  getPageBySlug,
  createPage,
  updatePage,
  deletePage
} = require('../controllers/staticPageController');

router.get('/', getPublicPages);
router.get('/admin/all', protect, admin, getAllPagesAdmin);
router.get('/:slug', getPageBySlug);

router.post('/', protect, admin, createPage);
router.put('/:id', protect, admin, updatePage);
router.delete('/:id', protect, admin, deletePage);

module.exports = router;
