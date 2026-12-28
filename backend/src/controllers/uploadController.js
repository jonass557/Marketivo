const asyncHandler = require('express-async-handler');
const cloudinary = require('cloudinary').v2;
const fs = require('fs');
const path = require('path');

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const permanentDigitalDir = path.join(__dirname, '../../uploads/digital');
if (!fs.existsSync(permanentDigitalDir)) {
  fs.mkdirSync(permanentDigitalDir, { recursive: true });
}

const resolveUploadedFile = (req) => {
  if (req.file) return req.file;
  if (req.files?.image?.[0]) return req.files.image[0];
  if (req.files?.file?.[0]) return req.files.file[0];
  return null;
};

const cleanupTempFile = (filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    fs.unlink(filePath, () => {});
  }
};

// @desc    Upload image or document to Cloudinary
// @route   POST /api/upload
// @access  Private
const uploadImage = asyncHandler(async (req, res) => {
  const file = resolveUploadedFile(req);
  if (!file) {
    res.status(400);
    throw new Error('Aucun fichier fourni');
  }

  try {
    let result;
    if (file.path) {
      result = await cloudinary.uploader.upload(file.path, {
        folder: 'myshop',
        resource_type: 'auto'
      });
    } else {
      const b64 = Buffer.from(file.buffer).toString('base64');
      const dataURI = `data:${file.mimetype};base64,${b64}`;
      result = await cloudinary.uploader.upload(dataURI, {
        folder: 'myshop',
        resource_type: 'auto'
      });
    }

    res.json({
      url: result.secure_url,
      public_id: result.public_id,
      name: file.originalname,
      size: file.size
    });
  } catch (error) {
    console.error('Cloudinary error:', error);
    res.status(500);
    throw new Error('Erreur lors de l\'upload du fichier');
  } finally {
    cleanupTempFile(file.path);
  }
});

// @desc    Upload digital product or KYC document (CAPACITÉ ILLIMITÉE : upload_large par morceaux + fallback disque local)
// @route   POST /api/upload/file
// @access  Private
const uploadFile = asyncHandler(async (req, res) => {
  const file = resolveUploadedFile(req);
  if (!file) {
    res.status(400);
    throw new Error('Aucun fichier fourni');
  }

  try {
    // 1. Tenter upload_large Cloudinary (upload chunké haute capacité)
    if (file.path && process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY) {
      try {
        const result = await new Promise((resolve, reject) => {
          cloudinary.uploader.upload_large(
            file.path,
            {
              folder: 'myshop/digital',
              resource_type: 'auto',
              use_filename: true,
              chunk_size: 20 * 1024 * 1024 // morceaux de 20 Mo
            },
            (err, resUpload) => (err ? reject(err) : resolve(resUpload))
          );
        });
        cleanupTempFile(file.path);
        return res.json({
          url: result.secure_url,
          public_id: result.public_id,
          name: file.originalname,
          size: file.size,
          mimeType: file.mimetype
        });
      } catch (cloudErr) {
        console.warn('Cloudinary upload_large fallback vers stockage serveur illimité:', cloudErr.message);
      }
    }

    // 2. Fallback stockage serveur persistant sans limite de taille (pour fichiers très volumineux > quota Cloudinary)
    const ext = path.extname(file.originalname || '');
    const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
    const destPath = path.join(permanentDigitalDir, safeName);

    if (file.path) {
      try {
        fs.renameSync(file.path, destPath);
      } catch {
        fs.copyFileSync(file.path, destPath);
        cleanupTempFile(file.path);
      }
    } else if (file.buffer) {
      fs.writeFileSync(destPath, file.buffer);
    }

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    return res.json({
      url: `${baseUrl}/uploads/digital/${encodeURIComponent(safeName)}`,
      public_id: `local_digital_${safeName}`,
      name: file.originalname,
      size: file.size,
      mimeType: file.mimetype
    });
  } catch (error) {
    cleanupTempFile(file.path);
    console.error('Upload file error:', error);
    res.status(500);
    throw new Error('Erreur lors de l\'upload du fichier digital');
  }
});

// @desc    Delete image from Cloudinary
// @route   DELETE /api/upload/:publicId
// @access  Private
const deleteImage = asyncHandler(async (req, res) => {
  try {
    const result = await cloudinary.uploader.destroy(req.params.publicId);
    res.json({ message: 'Image supprimée', result });
  } catch (error) {
    res.status(500);
    throw new Error('Erreur lors de la suppression de l\'image');
  }
});

module.exports = { uploadImage, uploadFile, deleteImage };
