const db = require('../config/db');
const { logAudit } = require('../services/auditService');

// @desc    Purchase a book
// @route   POST /api/purchases
// @access  Private (Reader)
const purchaseBook = async (req, res, next) => {
  try {
    const { book_id } = req.body;
    const user_id = req.user.id;

    // Check book exists
    const book = await db.query('SELECT * FROM books WHERE id = $1', [book_id]);
    if (book.rows.length === 0) {
      res.status(404);
      throw new Error('Book not found');
    }

    const foundBook = book.rows[0];
    if (foundBook.copyright_status && foundBook.copyright_status !== 'APPROVED') {
      res.status(403);
      throw new Error('This book is pending admin approval or has been blocked.');
    }
    const price = parseFloat(foundBook.price || 0);
    if (!foundBook.is_free && price > 0) {
      res.status(400);
      throw new Error('Paid books must be purchased with GETSE Tokens via /api/payments/purchase-with-tokens.');
    }

    // Check if already purchased
    const existing = await db.query(
      'SELECT * FROM purchases WHERE user_id = $1 AND book_id = $2',
      [user_id, book_id]
    );
    if (existing.rows.length > 0) {
      res.status(400);
      throw new Error('You have already purchased this book');
    }

    // Record purchase
    const { rows } = await db.query(
      'INSERT INTO purchases (user_id, book_id) VALUES ($1, $2) RETURNING *',
      [user_id, book_id]
    );

    await logAudit({
      section: 'BOOKS',
      action: 'FREE_BOOK_ADDED_TO_LIBRARY',
      req,
      targetType: 'book',
      targetId: book_id,
      summary: `${req.user.username} added free book "${foundBook.title}" to library`,
      metadata: { book_id, title: foundBook.title },
    });

    res.status(201).json({
      message: 'Book purchased successfully',
      purchase: rows[0],
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get user's purchased library
// @route   GET /api/purchases/library
// @access  Private
const getMyLibrary = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT b.id, b.title, b.description, b.cover_image_url, b.file_url,
              b.audio_url, b.book_type, b.audio_duration, b.is_free, b.price,
              b.language, b.published_at, b.eipa_status, b.eipa_reg_number,
              u.username AS author_name, p.purchase_date,
              (SELECT COUNT(*)::int FROM purchases p2 WHERE p2.book_id = b.id) AS total_purchases,
              (SELECT COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0.0) FROM reviews r WHERE r.book_id = b.id) AS avg_rating,
              (SELECT COUNT(r.id)::int FROM reviews r WHERE r.book_id = b.id) AS review_count
       FROM purchases p
       JOIN books b ON p.book_id = b.id
       JOIN users u ON b.author_id = u.id
       WHERE p.user_id = $1
       ORDER BY p.purchase_date DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
};

// @desc    Get author's revenue dashboard
// @route   GET /api/purchases/revenue
// @access  Private (Author, Admin)
const getAuthorRevenue = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT b.title, COUNT(p.id) AS total_sales, SUM(b.price) AS total_revenue
       FROM books b
       LEFT JOIN purchases p ON b.id = p.book_id
       WHERE b.author_id = $1
       GROUP BY b.title
       ORDER BY total_sales DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
};

module.exports = { purchaseBook, getMyLibrary, getAuthorRevenue };
