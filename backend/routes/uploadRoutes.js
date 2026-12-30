const express = require('express');
const router = express.Router();
const { uploadPdfHandler, uploadImageHandler, uploadAudioHandler, uploadCopyrightHandler } = require('../controllers/uploadController');
const { protect } = require('../middleware/authMiddleware');

// Routes require a logged-in user (author or admin)
router.post('/pdf', protect, uploadPdfHandler);
router.post('/image', protect, uploadImageHandler);
router.post('/audio', protect, uploadAudioHandler);
router.post('/copyright', protect, uploadCopyrightHandler);

module.exports = router;
