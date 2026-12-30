const express = require('express');
const router = express.Router();
const {
  getWallet,
  getChapaConfigStatus,
  initiateTokenDeposit,
  verifyTokenDeposit,
  chapaCallback,
  chapaWebhook,
  chapaReturnPage,
  chapaTestCheckoutPage,
  chapaTestComplete,
  purchaseBookWithTokens,
  initiatePayment,
  confirmPayment,
} = require('../controllers/paymentController');
const { protect } = require('../middleware/authMiddleware');

// Public Chapa hosted checkout / webhook / callback routes
router.get('/chapa/callback', chapaCallback);
router.post('/chapa/callback', chapaCallback);
router.post('/chapa/webhook', chapaWebhook);
router.get('/chapa/return', chapaReturnPage);
router.get('/chapa/test-checkout', chapaTestCheckoutPage);
router.get('/chapa/test-complete', chapaTestComplete);

// Authenticated GETSE Token Wallet & Chapa Test Mode deposits
router.get('/chapa/status', protect, getChapaConfigStatus);
router.get('/wallet', protect, getWallet);
router.post('/deposit/initiate', protect, initiateTokenDeposit);
router.post('/deposit/verify', protect, verifyTokenDeposit);
router.post('/purchase-with-tokens', protect, purchaseBookWithTokens);

// Legacy endpoints preserved for backwards compatibility
router.post('/initiate', protect, initiatePayment);
router.post('/confirm', protect, confirmPayment);

module.exports = router;
