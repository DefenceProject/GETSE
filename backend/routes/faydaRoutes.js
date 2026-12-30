const express = require('express');
const router = express.Router();
const {
  getFaydaStatus,
  initiateFaydaVerification,
  renderFaydaTestAuthorize,
  completeFaydaTestAuthorize,
  handleFaydaCallback,
} = require('../controllers/faydaController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.get('/status', protect, getFaydaStatus);
router.post('/initiate', protect, authorize('AUTHOR', 'ADMIN'), initiateFaydaVerification);
router.get('/test-authorize', renderFaydaTestAuthorize);
router.post('/test-authorize/complete', express.urlencoded({ extended: false }), completeFaydaTestAuthorize);
router.get('/callback', handleFaydaCallback);

module.exports = router;
