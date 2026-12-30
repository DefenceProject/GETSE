const express = require('express');
const router = express.Router();
const {
  getBooks,
  getMarketPolicy,
  getBookById,
  checkCopyrightPreflight,
  createBook,
  updateBook,
  deleteBook,
  streamBookFile,
  downloadBook
} = require('../controllers/bookController');
const {
  getBookReviews,
  addOrUpdateReview,
  deleteReview,
  reportCopyrightViolation,
} = require('../controllers/reviewController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.get('/', getBooks);
router.get('/market-policy', getMarketPolicy);
router.get('/:id', getBookById);
router.get('/:id/read', protect, streamBookFile);
router.get('/:id/download', protect, downloadBook);

// Reviews & Ratings
router.get('/:id/reviews', getBookReviews);
router.post('/:id/reviews', protect, addOrUpdateReview);
router.delete('/:id/reviews/:reviewId', protect, deleteReview);

// Copyright Violation Report (Readers reporting suspicious books)
router.post('/:id/report-copyright', protect, reportCopyrightViolation);

// Copyright & EIPA pre-flight check (must come BEFORE /:id routes to avoid collision)
router.post('/check-copyright', protect, authorize('AUTHOR', 'ADMIN'), checkCopyrightPreflight);
router.post('/', protect, authorize('AUTHOR', 'ADMIN'), createBook);
router.put('/:id', protect, authorize('AUTHOR', 'ADMIN'), updateBook);
router.delete('/:id', protect, authorize('AUTHOR', 'ADMIN'), deleteBook);

module.exports = router;
