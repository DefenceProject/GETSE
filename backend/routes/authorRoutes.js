const express = require('express');
const router  = express.Router();
const { protect, authorize } = require('../middleware/authMiddleware');
const {
  getPublicAuthorProfile,
  getAuthorProfile,
  updateAuthorProfile,
  updateAuthorProfileInfo,
  getPaymentSettings,
  savePaymentSettings,
  getMyTransactions,
  getMyReviews,
  replyToReview,
  getMyBooks,
  getMyWithdrawals,
  requestWithdrawal,
} = require('../controllers/authorController');

const authorOnly = [protect, authorize('AUTHOR', 'ADMIN')];

router.get ('/public/:id',                 getPublicAuthorProfile);
router.get ('/profile',                    ...authorOnly, getAuthorProfile);
router.put ('/profile',                    ...authorOnly, updateAuthorProfile);
router.put ('/profile-info',               ...authorOnly, updateAuthorProfileInfo);
router.get ('/payment-settings',           ...authorOnly, getPaymentSettings);
router.put ('/payment-settings',           ...authorOnly, savePaymentSettings);
router.get ('/books',                      ...authorOnly, getMyBooks);
router.get ('/transactions',               ...authorOnly, getMyTransactions);
router.get ('/withdrawals',                ...authorOnly, getMyWithdrawals);
router.post('/withdrawals',                ...authorOnly, requestWithdrawal);
router.get ('/reviews',                    ...authorOnly, getMyReviews);
router.post('/reviews/:reviewId/reply',    ...authorOnly, replyToReview);

module.exports = router;
