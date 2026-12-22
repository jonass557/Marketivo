const express = require('express');
const router = express.Router();
const multer = require('multer');
const { uploadImage, uploadFile, deleteImage } = require('../controllers/uploadController');
const { protect } = require('../middleware/auth');

// Configure multer for memory storage (up to 25MB for images/documents)
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 25 * 1024 * 1024 // 25MB max
  }
});

router.post('/', protect, upload.fields([{ name: 'image', maxCount: 1 }, { name: 'file', maxCount: 1 }]), uploadImage);
router.post('/file', protect, upload.fields([{ name: 'file', maxCount: 1 }, { name: 'image', maxCount: 1 }]), uploadFile);
router.delete('/:publicId', protect, deleteImage);

module.exports = router;
