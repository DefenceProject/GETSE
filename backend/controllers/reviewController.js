const db = require('../config/db');
const { createNotification } = require('./notificationController');
const { logAudit } = require('../services/auditService');

// @desc    Add or update review for a book
// @route   POST /api/books/:id/reviews
// @access  Private
const addOrUpdateReview = async (req, res, next) => {
  try {
    const bookId = parseInt(req.params.id);
    const userId = req.user.id;
    const { rating, comment } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      res.status(400);
      throw new Error('Rating must be an integer between 1 and 5');
    }

    if (!comment || !comment.trim()) {
      res.status(400);
      throw new Error('Comment cannot be empty');
    }

    // Verify book exists
    const bookResult = await db.query(
      'SELECT id, title, author_id FROM books WHERE id = $1',
      [bookId]
    );

    if (bookResult.rows.length === 0) {
      res.status(404);
      throw new Error('Book not found');
    }

    const book = bookResult.rows[0];

    // Enforce purchase requirement before rating/reviewing
    const purchaseCheck = await db.query(
      'SELECT 1 FROM purchases WHERE user_id = $1 AND book_id = $2 LIMIT 1',
      [userId, bookId]
    );
    if (purchaseCheck.rows.length === 0) {
      res.status(403);
      throw new Error('You can only rate and review this book after purchasing it.');
    }

    // Upsert review
    const { rows } = await db.query(
      `INSERT INTO reviews (book_id, user_id, rating, comment, created_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT (book_id, user_id)
       DO UPDATE SET
         rating = EXCLUDED.rating,
         comment = EXCLUDED.comment,
         created_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [bookId, userId, rating, comment.trim()]
    );

    // Notify author if reviewer is not the author
    if (book.author_id && book.author_id !== userId) {
      const truncatedComment = comment.length > 70 ? comment.substring(0, 67) + '...' : comment;
      const reviewerName = req.user.username || 'A reader';
      await createNotification(
        book.author_id,
        `💬 New Review on "${book.title}"`,
        `${reviewerName} rated your book ${rating}★: "${truncatedComment}"`,
        'info'
      );
    }

    // Fetch updated summary
    const summaryResult = await db.query(
      `SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 0.0) AS avg_rating,
              COUNT(id)::int AS review_count
       FROM reviews WHERE book_id = $1`,
      [bookId]
    );

    res.status(201).json({
      message: 'Review submitted successfully',
      review: rows[0],
      summary: summaryResult.rows[0]
    });

    await logAudit({
      section: 'REVIEWS',
      action: 'REVIEW_SUBMITTED',
      req,
      targetType: 'book',
      targetId: bookId,
      summary: `${req.user.username} rated "${book.title}" ${rating}★`,
      metadata: { book_id: bookId, rating, review_id: rows[0].id },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all reviews for a book
// @route   GET /api/books/:id/reviews
// @access  Public
const getBookReviews = async (req, res, next) => {
  try {
    const bookId = parseInt(req.params.id);

    const { rows } = await db.query(
      `SELECT r.id, r.book_id, r.user_id, r.rating, r.comment, r.created_at,
              u.username AS reviewer_name,
              u.username AS reader_name,
              rr.reply, rr.created_at AS replied_at,
              EXISTS (
                SELECT 1 FROM purchases p 
                WHERE p.user_id = r.user_id AND p.book_id = r.book_id
              ) AS is_verified_reader
       FROM reviews r
       JOIN users u ON r.user_id = u.id
       LEFT JOIN review_replies rr ON r.id = rr.review_id
       WHERE r.book_id = $1
       ORDER BY r.created_at DESC`,
      [bookId]
    );

    const summaryResult = await db.query(
      `SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 0.0) AS avg_rating,
              COUNT(id)::int AS review_count
       FROM reviews WHERE book_id = $1`,
      [bookId]
    );

    res.json({
      reviews: rows,
      summary: summaryResult.rows[0] || { avg_rating: 0.0, review_count: 0 }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a review
// @route   DELETE /api/books/:id/reviews/:reviewId
// @access  Private
const deleteReview = async (req, res, next) => {
  try {
    const bookId = parseInt(req.params.id);
    const reviewId = parseInt(req.params.reviewId);
    const userId = req.user.id;
    const role = req.user.role;

    const { rows } = await db.query(
      `DELETE FROM reviews 
       WHERE id = $1 AND book_id = $2 AND (user_id = $3 OR $4 = 'ADMIN')
       RETURNING *`,
      [reviewId, bookId, userId, role]
    );

    if (rows.length === 0) {
      res.status(404);
      throw new Error('Review not found or not authorized to delete');
    }

    await logAudit({
      section: 'REVIEWS',
      action: 'REVIEW_DELETED',
      req,
      targetType: 'review',
      targetId: reviewId,
      summary: `${req.user.username} deleted review #${reviewId} on book #${bookId}`,
      metadata: { book_id: bookId, review_id: reviewId },
    });

    res.json({ message: 'Review deleted successfully' });
  } catch (error) {
    next(error);
  }
};

// @desc    Report copyright violation on a book
// @route   POST /api/books/:id/report-copyright
// @access  Private (or Public with optional user)
const reportCopyrightViolation = async (req, res, next) => {
  try {
    const bookId = parseInt(req.params.id);
    const reporterId = req.user ? req.user.id : null;
    const reason = req.body.reason;
    const detailsText = (req.body.details || req.body.description || '').trim();

    if (!reason) {
      res.status(400);
      throw new Error('Please provide a reason for the copyright report');
    }

    // Verify book exists
    const bookResult = await db.query(
      'SELECT id, title, author_id FROM books WHERE id = $1',
      [bookId]
    );

    if (bookResult.rows.length === 0) {
      res.status(404);
      throw new Error('Book not found');
    }

    const book = bookResult.rows[0];

    // Enforce purchase requirement before reporting
    if (!reporterId) {
      res.status(401);
      throw new Error('Please log in and purchase this book before reporting.');
    }
    const purchaseCheck = await db.query(
      'SELECT 1 FROM purchases WHERE user_id = $1 AND book_id = $2 LIMIT 1',
      [reporterId, bookId]
    );
    if (purchaseCheck.rows.length === 0) {
      res.status(403);
      throw new Error('You can only report a book after purchasing it.');
    }

    const { rows } = await db.query(
      `INSERT INTO copyright_reports (book_id, reporter_id, reason, details, description, status)
       VALUES ($1, $2, $3, $4, $4, 'PENDING')
       RETURNING *`,
      [bookId, reporterId, reason, detailsText]
    );

    // Notify admins
    const admins = await db.query("SELECT id FROM users WHERE role = 'ADMIN'");
    for (const admin of admins.rows) {
      await createNotification(
        admin.id,
        `⚠️ Copyright Violation Report: "${book.title}"`,
        `Reason: ${reason}. Details: ${detailsText.length > 70 ? detailsText.substring(0, 67) + '...' : detailsText}`,
        'warning'
      );
    }

    await logAudit({
      section: 'MODERATION',
      action: 'COPYRIGHT_REPORT_SUBMITTED',
      status: 'WARNING',
      req,
      targetType: 'book',
      targetId: bookId,
      summary: `${req.user?.username || 'Reader'} reported copyright violation on "${book.title}" (${reason})`,
      metadata: { report_id: rows[0].id, book_id: bookId, reason },
    });

    res.status(201).json({
      message: 'Copyright report submitted successfully. Our compliance team will review it.',
      report: rows[0]
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  addOrUpdateReview,
  getBookReviews,
  deleteReview,
  reportCopyrightViolation,
};
