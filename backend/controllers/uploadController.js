const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Ensure uploads directory exists
const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const pdfDir = path.join(uploadDir, 'pdfs');
const imgDir = path.join(uploadDir, 'images');
const audioDir = path.join(uploadDir, 'audio');
const copyrightDir = path.join(uploadDir, 'copyrights');
if (!fs.existsSync(pdfDir)) fs.mkdirSync(pdfDir, { recursive: true });
if (!fs.existsSync(imgDir)) fs.mkdirSync(imgDir, { recursive: true });
if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });
if (!fs.existsSync(copyrightDir)) fs.mkdirSync(copyrightDir, { recursive: true });

const pdfStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, pdfDir),
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});

const imgStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, imgDir),
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});

const audioStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, audioDir),
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});

const copyrightStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, copyrightDir),
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});

const uploadPdf = multer({
  storage: pdfStorage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== 'application/pdf' && path.extname(file.originalname).toLowerCase() !== '.pdf') {
      return cb(new Error('Only PDF files are allowed'));
    }
    cb(null, true);
  },
});

const uploadImage = multer({
  storage: imgStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (req, file, cb) => {
    const allowedExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.heic', '.heif', '.avif', '.svg'];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (file.mimetype.startsWith('image/') || allowedExt.includes(ext)) {
      return cb(null, true);
    }
    return cb(new Error('Only image files (PNG, JPEG, WEBP, GIF, BMP, HEIC, AVIF) are allowed'));
  },
});

const uploadAudio = multer({
  storage: audioStorage,
  limits: { fileSize: 150 * 1024 * 1024 }, // 150 MB
  fileFilter: (req, file, cb) => {
    const allowed = ['audio/mpeg', 'audio/mp3', 'audio/m4a', 'audio/x-m4a', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/ogg', 'audio/webm'];
    if (!file.mimetype.startsWith('audio/') && !allowed.includes(file.mimetype)) {
      return cb(new Error('Only audio files (MP3, M4A, WAV, AAC, OGG) are allowed'));
    }
    cb(null, true);
  },
});

const uploadCopyright = multer({
  storage: copyrightStorage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
  fileFilter: (req, file, cb) => {
    const allowedExt = ['.pdf', '.png', '.jpg', '.jpeg', '.doc', '.docx'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExt.includes(ext)) {
      return cb(new Error('Copyright document must be PDF, Image (PNG/JPG), or Word (.doc/.docx)'));
    }
    cb(null, true);
  },
});

const uploadPdfHandler = (req, res, next) => {
  uploadPdf.single('file')(req, res, (err) => {
    if (err) {
      res.status(400);
      return next(new Error(err.message || 'PDF upload failed'));
    }
    if (!req.file) {
      res.status(400);
      return next(new Error('No file provided'));
    }
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const fileUrl = `${baseUrl}/uploads/pdfs/${req.file.filename}`;
    res.json({ url: fileUrl, filename: req.file.originalname, size: req.file.size });
  });
};

const uploadImageHandler = (req, res, next) => {
  uploadImage.single('file')(req, res, (err) => {
    if (err) {
      res.status(400);
      return next(new Error(err.message || 'Image upload failed'));
    }
    if (!req.file) {
      res.status(400);
      return next(new Error('No file provided'));
    }
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const fileUrl = `${baseUrl}/uploads/images/${req.file.filename}`;
    res.json({ url: fileUrl, filename: req.file.originalname, size: req.file.size });
  });
};

const uploadAudioHandler = (req, res, next) => {
  uploadAudio.single('file')(req, res, (err) => {
    if (err) {
      res.status(400);
      return next(new Error(err.message || 'Audio upload failed'));
    }
    if (!req.file) {
      res.status(400);
      return next(new Error('No audio file provided'));
    }
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const fileUrl = `${baseUrl}/uploads/audio/${req.file.filename}`;
    res.json({ url: fileUrl, filename: req.file.originalname, size: req.file.size });
  });
};

const uploadCopyrightHandler = (req, res, next) => {
  uploadCopyright.single('file')(req, res, (err) => {
    if (err) {
      res.status(400);
      return next(new Error(err.message || 'Copyright document upload failed'));
    }
    if (!req.file) {
      res.status(400);
      return next(new Error('No copyright document provided'));
    }
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const fileUrl = `${baseUrl}/uploads/copyrights/${req.file.filename}`;
    res.json({ url: fileUrl, filename: req.file.originalname, size: req.file.size });
  });
};

module.exports = { uploadPdfHandler, uploadImageHandler, uploadAudioHandler, uploadCopyrightHandler };
