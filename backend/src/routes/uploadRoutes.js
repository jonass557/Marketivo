const express = require('express');
const router = express.Router();
const multer = require('multer');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { uploadImage, uploadFile, deleteImage } = require('../controllers/uploadController');
const { protect } = require('../middleware/auth');

const tmpUploadDir = path.join(os.tmpdir(), 'marketivo_uploads');
if (!fs.existsSync(tmpUploadDir)) {
  fs.mkdirSync(tmpUploadDir, { recursive: true });
}

// Stockage sur disque temporaire SANS limite de taille pour permettre des fichiers digitaux de capacité illimitée
const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, tmpUploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '');
    const safeBase = path.basename(file.originalname || 'file', ext).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    cb(null, `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeBase}${ext}`);
  }
});

// Upload général / images
const uploadGeneral = multer({
  storage: diskStorage
});

// Upload fichiers digitaux : capacité ILLIMITÉE (aucune limite fileSize)
const uploadUnlimited = multer({
  storage: diskStorage
});

router.post('/', protect, uploadGeneral.fields([{ name: 'image', maxCount: 1 }, { name: 'file', maxCount: 1 }]), uploadImage);
router.post('/single', protect, uploadGeneral.fields([{ name: 'image', maxCount: 1 }, { name: 'file', maxCount: 1 }]), uploadImage);
router.post('/file', protect, uploadUnlimited.fields([{ name: 'file', maxCount: 1 }, { name: 'image', maxCount: 1 }]), uploadFile);
router.delete('/:publicId', protect, deleteImage);

module.exports = router;
