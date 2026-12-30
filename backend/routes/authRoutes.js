const express = require('express');
const router = express.Router();
const {
  sendRegistrationOtp,
  registerUser,
  loginUser,
  adminLoginStep1,
  adminLoginVerifyOtp,
  sendForgotPasswordOtp,
  verifyForgotPasswordOtpLogin,
  resetPasswordAfterOtp,
  changePassword,
  getMe,
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { createRateLimiter } = require('../middleware/rateLimiter');

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many login attempts from this IP. Please try again in 15 minutes.',
});

const adminLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'Too many admin login attempts from this IP. Please try again in 15 minutes.',
});

router.post('/send-otp', loginLimiter, sendRegistrationOtp);
router.post('/register', loginLimiter, registerUser);
router.post('/login', loginLimiter, loginUser);
router.post('/admin/login', adminLimiter, adminLoginStep1);
router.post('/admin/verify-otp', adminLimiter, adminLoginVerifyOtp);
router.post('/forgot-password', loginLimiter, sendForgotPasswordOtp);
router.post('/otp-login', loginLimiter, verifyForgotPasswordOtpLogin);
router.post('/reset-password', protect, resetPasswordAfterOtp);
router.post('/change-password', protect, changePassword);
router.get('/me', protect, getMe);

module.exports = router;
