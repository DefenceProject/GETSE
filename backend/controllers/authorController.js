const db = require('../config/db');
const { logAudit } = require('../services/auditService');

// ─── Helper to create notification (lazy import to avoid circular deps) ─────
let _createNotification;
const notify = async (...args) => {
  if (!_createNotification) {
    _createNotification = require('./notificationController').createNotification;
  }
  return _createNotification(...args);
};

// ─── GET /api/author/profile ─────────────────────────────────────────────────
const getAuthorProfile = async (req, res, next) => {
  try {
    const userRes = await db.query(
      `SELECT id, username, email, role, avatar_url, bio, is_profile_completed,
              COALESCE(fayda_verified, FALSE) AS fayda_verified,
              fayda_fan_masked, fayda_verified_name, fayda_verified_phone, fayda_verified_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    const user = userRes.rows[0];
    const payRes = await db.query(
      'SELECT cbe_account, telebirr_phone, updated_at FROM author_payment_settings WHERE user_id = $1',
      [req.user.id]
    );
    const pay = payRes.rows[0] || {};
    res.json({
      ...user,
      cbe_account: pay.cbe_account || '',
      telebirr_phone: pay.telebirr_phone || '',
      has_payout_configured: Boolean(pay.cbe_account?.trim() && pay.telebirr_phone?.trim()),
    });
  } catch (err) { next(err); }
};

const validatePayoutCredentials = (rawCbe, rawPhone) => {
  const cbe = String(rawCbe || '').trim();
  const phone = String(rawPhone || '').trim().replace(/\s+/g, '');

  if (!cbe || !phone) {
    const err = new Error('Both your CBE Bank Account number and Telebirr phone number are required before publishing.');
    err.statusCode = 400;
    throw err;
  }
  if (!/^\d{10,20}$/.test(cbe)) {
    const err = new Error('Please enter a valid CBE Bank Account number (10-20 digits).');
    err.statusCode = 400;
    throw err;
  }
  if (!/^(09|07|\+?251[79])\d{8}$/.test(phone)) {
    const err = new Error('Please enter a valid Ethiopian phone number (e.g. 09XXXXXXXX or 07XXXXXXXX).');
    err.statusCode = 400;
    throw err;
  }
  return { cbe, phone };
};

// ─── PUT /api/author/profile ─────────────────────────────────────────────────
const updateAuthorProfile = async (req, res, next) => {
  try {
    const { avatar_url, bio, cbe_account, telebirr_phone } = req.body;
    let validated;
    try {
      validated = validatePayoutCredentials(cbe_account, telebirr_phone);
    } catch (valErr) {
      res.status(valErr.statusCode || 400);
      throw valErr;
    }

    // Update user table
    const userRes = await db.query(
      `UPDATE users
       SET avatar_url = COALESCE($1, avatar_url),
           bio = COALESCE($2, bio),
           is_profile_completed = TRUE
       WHERE id = $3
       RETURNING id, username, email, role, avatar_url, bio, is_profile_completed`,
      [avatar_url || null, bio || null, req.user.id]
    );

    await db.query(
      `INSERT INTO author_payment_settings (user_id, cbe_account, telebirr_phone, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         cbe_account    = EXCLUDED.cbe_account,
         telebirr_phone = EXCLUDED.telebirr_phone,
         updated_at     = NOW()`,
      [req.user.id, validated.cbe, validated.phone]
    );

    await logAudit({
      section: 'AUTHOR',
      action: 'AUTHOR_PROFILE_UPDATED',
      req,
      targetType: 'user',
      targetId: req.user.id,
      summary: `${req.user.username} updated author profile & payout accounts`,
      metadata: { cbe_account: validated.cbe, telebirr_phone: validated.phone },
    });

    res.json({
      message: 'Profile & payout accounts saved! You can now publish books.',
      profile: {
        ...userRes.rows[0],
        cbe_account: validated.cbe,
        telebirr_phone: validated.phone,
        has_payout_configured: true,
      }
    });
  } catch (err) { next(err); }
};

// ─── GET /api/author/payment-settings ────────────────────────────────────────
const getPaymentSettings = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT cbe_account, telebirr_phone, updated_at FROM author_payment_settings WHERE user_id = $1',
      [req.user.id]
    );
    res.json(rows[0] || { cbe_account: '', telebirr_phone: '' });
  } catch (err) { next(err); }
};

// ─── PUT /api/author/payment-settings ────────────────────────────────────────
const savePaymentSettings = async (req, res, next) => {
  try {
    let validated;
    try {
      validated = validatePayoutCredentials(req.body.cbe_account, req.body.telebirr_phone);
    } catch (valErr) {
      res.status(valErr.statusCode || 400);
      throw valErr;
    }
    const { cbe, phone } = validated;

    const { rows } = await db.query(
      `INSERT INTO author_payment_settings (user_id, cbe_account, telebirr_phone, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         cbe_account    = EXCLUDED.cbe_account,
         telebirr_phone = EXCLUDED.telebirr_phone,
         updated_at     = NOW()
       RETURNING cbe_account, telebirr_phone, updated_at`,
      [req.user.id, cbe, phone]
    );

    await db.query('UPDATE users SET is_profile_completed = TRUE WHERE id = $1', [req.user.id]);

    await logAudit({
      section: 'AUTHOR',
      action: 'AUTHOR_PAYOUT_SETTINGS_SAVED',
      req,
      targetType: 'user',
      targetId: req.user.id,
      summary: `${req.user.username} updated payout accounts (CBE & Telebirr)`,
      metadata: { cbe_account: cbe, telebirr_phone: phone },
    });

    res.json({
      message: 'Payment settings saved! You are now cleared to publish books.',
      has_payout_configured: true,
      settings: rows[0],
    });
  } catch (err) { next(err); }
};

// ─── GET /api/author/transactions ────────────────────────────────────────────
const getMyTransactions = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT
         p.id,
         b.title          AS book_title,
         b.cover_image_url AS cover_url,
         u.username       AS buyer_name,
         py.amount        AS price,
         py.author_amount,
         py.admin_amount,
         py.provider,
         py.transaction_ref,
         py.status,
         py.created_at    AS sale_date
       FROM payments py
       JOIN books    b ON py.book_id  = b.id
       JOIN users    u ON py.user_id  = u.id
       LEFT JOIN purchases p ON (p.user_id = py.user_id AND p.book_id = py.book_id)
       WHERE b.author_id = $1
         AND py.status   = 'COMPLETED'
       ORDER BY py.created_at DESC`,
      [req.user.id]
    );

    // summary
    const totalRevenue    = rows.reduce((s, r) => s + parseFloat(r.price || 0), 0);
    const authorEarnings  = rows.reduce((s, r) => s + parseFloat(r.author_amount || r.price * 0.93 || 0), 0);
    const adminCommission = rows.reduce((s, r) => s + parseFloat(r.admin_amount  || r.price * 0.07 || 0), 0);

    res.json({
      transactions: rows,
      summary: {
        total_sales:      rows.length,
        total_revenue:    totalRevenue.toFixed(2),
        author_earnings:  authorEarnings.toFixed(2),
        admin_commission: adminCommission.toFixed(2),
      }
    });
  } catch (err) { next(err); }
};

// ─── GET /api/author/reviews ──────────────────────────────────────────────────
const getMyReviews = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT
         r.id,
         r.rating,
         r.comment,
         r.created_at,
         b.id    AS book_id,
         b.title AS book_title,
         u.username AS reader_name,
         rr.reply,
         rr.created_at AS replied_at
       FROM reviews r
       JOIN books b ON r.book_id = b.id
       JOIN users u ON r.user_id = u.id
       LEFT JOIN review_replies rr ON rr.review_id = r.id
       WHERE b.author_id = $1
       ORDER BY r.created_at DESC`,
      [req.user.id]
    );

    // group by book
    const byBook = {};
    for (const row of rows) {
      if (!byBook[row.book_id]) {
        byBook[row.book_id] = { book_id: row.book_id, book_title: row.book_title, reviews: [] };
      }
      byBook[row.book_id].reviews.push({
        id:         row.id,
        rating:     row.rating,
        comment:    row.comment,
        created_at: row.created_at,
        reader_name: row.reader_name,
        reply:      row.reply || null,
        replied_at: row.replied_at || null,
      });
    }

    res.json({ books: Object.values(byBook), total: rows.length });
  } catch (err) { next(err); }
};

// ─── POST /api/author/reviews/:reviewId/reply ─────────────────────────────────
const replyToReview = async (req, res, next) => {
  try {
    const reviewId = parseInt(req.params.reviewId);
    const { reply } = req.body;

    if (!reply || !reply.trim()) {
      res.status(400);
      throw new Error('Reply text cannot be empty');
    }

    // verify the review belongs to one of this author's books
    const check = await db.query(
      `SELECT r.id, r.user_id AS reader_id, b.title AS book_title, b.author_id
       FROM reviews r
       JOIN books b ON r.book_id = b.id
       WHERE r.id = $1 AND b.author_id = $2`,
      [reviewId, req.user.id]
    );

    if (check.rows.length === 0) {
      res.status(404);
      throw new Error('Review not found or not on your book');
    }

    const review = check.rows[0];

    // upsert reply
    const { rows } = await db.query(
      `INSERT INTO review_replies (review_id, author_id, reply, created_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (review_id) DO UPDATE SET reply = EXCLUDED.reply, created_at = NOW()
       RETURNING *`,
      [reviewId, req.user.id, reply.trim()]
    );

    // notify the reader
    await notify(
      review.reader_id,
      `✍️ Author replied to your review`,
      `${req.user.username} replied to your review on "${review.book_title}": "${reply.length > 60 ? reply.substring(0, 57) + '...' : reply}"`,
      'info'
    );

    await logAudit({
      section: 'AUTHOR',
      action: 'AUTHOR_REVIEW_REPLIED',
      req,
      targetType: 'review',
      targetId: reviewId,
      summary: `${req.user.username} replied to review #${reviewId} on "${review.book_title}"`,
    });

    res.status(201).json({ message: 'Reply posted successfully', reply: rows[0] });
  } catch (err) { next(err); }
};

// ─── GET /api/author/books ───────────────────────────────────────────────────
const getMyBooks = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT b.id, b.title, b.description, b.cover_image_url, b.file_url, b.price,
              b.base_price, b.tax_amount, b.language, b.genre, b.book_type, b.is_free,
              b.copyright_status, b.copyright_score, b.copyright_details,
              b.eipa_reg_number, b.eipa_status, b.eipa_doc_url,
              b.is_government_book, b.gov_institution,
              b.admin_review_notes, b.reviewed_at, b.published_at,
              COUNT(DISTINCT p.id)::int AS total_purchases
       FROM books b
       LEFT JOIN purchases p ON b.id = p.book_id
       WHERE b.author_id = $1
       GROUP BY b.id
       ORDER BY b.published_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) { next(err); }
};

// ─── Author Balance & Withdrawals ────────────────────────────────────────────
const computeAuthorBalance = async (queryable, authorId) => {
  const { rows: earnRows } = await queryable.query(
    `SELECT COALESCE(SUM(COALESCE(py.author_amount, ROUND(py.amount * 0.93, 2))), 0) AS total_earned
     FROM payments py
     JOIN books b ON py.book_id = b.id
     WHERE b.author_id = $1 AND py.status = 'COMPLETED'`,
    [authorId]
  );
  const { rows: wRows } = await queryable.query(
    `SELECT
       COALESCE(SUM(amount) FILTER (WHERE status = 'PAID'), 0)    AS paid_total,
       COALESCE(SUM(amount) FILTER (WHERE status = 'PENDING'), 0) AS pending_total
     FROM author_withdrawals
     WHERE author_id = $1`,
    [authorId]
  );
  const totalEarned = parseFloat(earnRows[0]?.total_earned || 0);
  const paidTotal = parseFloat(wRows[0]?.paid_total || 0);
  const pendingTotal = parseFloat(wRows[0]?.pending_total || 0);
  const availableBalance = Math.max(0, parseFloat((totalEarned - paidTotal - pendingTotal).toFixed(2)));
  return {
    total_earned: parseFloat(totalEarned.toFixed(2)),
    paid_total: parseFloat(paidTotal.toFixed(2)),
    pending_total: parseFloat(pendingTotal.toFixed(2)),
    available_balance: availableBalance,
  };
};

// ─── GET /api/author/withdrawals ─────────────────────────────────────────────
const getMyWithdrawals = async (req, res, next) => {
  try {
    const balance = await computeAuthorBalance(db, req.user.id);
    const { rows: payRows } = await db.query(
      'SELECT cbe_account, telebirr_phone FROM author_payment_settings WHERE user_id = $1',
      [req.user.id]
    );
    const { rows: withdrawals } = await db.query(
      `SELECT id, amount, channel, account_number, status, payout_method, payout_ref, chapa_reference, admin_note, processed_at, created_at
       FROM author_withdrawals
       WHERE author_id = $1
       ORDER BY created_at DESC`,
      [req.user.id]
    );
    const pay = payRows[0] || {};
    res.json({
      balance,
      accounts: {
        cbe_account: pay.cbe_account || '',
        telebirr_phone: pay.telebirr_phone || '',
      },
      withdrawals,
    });
  } catch (err) {
    next(err);
  }
};

// ─── POST /api/author/withdrawals ────────────────────────────────────────────
const requestWithdrawal = async (req, res, next) => {
  const client = await db.getClient();
  try {
    const rawChannel = String(req.body.channel || 'TELEBIRR').trim().toUpperCase();
    const channel = rawChannel.includes('CBE') ? 'CBE' : rawChannel === 'TELEBIRR' ? 'TELEBIRR' : '';
    const requestedAmount = parseFloat(req.body.amount);

    if (!channel) {
      res.status(400);
      throw new Error('Channel must be TELEBIRR or CBE');
    }
    if (isNaN(requestedAmount) || requestedAmount < 1) {
      res.status(400);
      throw new Error('Minimum withdrawal amount is 1.00 ETB');
    }
    const amount = parseFloat(requestedAmount.toFixed(2));

    await client.query('BEGIN');
    // Serialize withdrawal requests for the same author
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);

    const { rows: payRows } = await client.query(
      'SELECT cbe_account, telebirr_phone FROM author_payment_settings WHERE user_id = $1',
      [req.user.id]
    );
    const pay = payRows[0] || {};
    const accountNumber = channel === 'TELEBIRR' ? (pay.telebirr_phone || '').trim() : (pay.cbe_account || '').trim();
    if (!accountNumber) {
      await client.query('ROLLBACK');
      res.status(400);
      throw new Error(`Please configure your ${channel === 'TELEBIRR' ? 'Telebirr phone number' : 'CBE bank account'} in Payout Settings first.`);
    }

    const balance = await computeAuthorBalance(client, req.user.id);
    if (amount > balance.available_balance) {
      await client.query('ROLLBACK');
      res.status(400);
      throw new Error(`Insufficient withdrawable balance. Available: ${balance.available_balance.toFixed(2)} ETB`);
    }

    const { rows: inserted } = await client.query(
      `INSERT INTO author_withdrawals (author_id, amount, channel, account_number, status)
       VALUES ($1, $2, $3, $4, 'PENDING')
       RETURNING *`,
      [req.user.id, amount, channel, accountNumber]
    );

    const updatedBalance = await computeAuthorBalance(client, req.user.id);
    await client.query('COMMIT');

    const { rows: admins } = await db.query("SELECT id FROM users WHERE role = 'ADMIN'");
    for (const admin of admins) {
      await notify(
        admin.id,
        '💸 Author Withdrawal Request',
        `${req.user.username} requested ${amount.toFixed(2)} ETB via ${channel} (${accountNumber}).`,
        'info'
      );
    }

    await logAudit({
      section: 'WITHDRAWALS',
      action: 'AUTHOR_WITHDRAWAL_REQUESTED',
      req,
      targetType: 'withdrawal',
      targetId: inserted[0].id,
      summary: `${req.user.username} requested ${amount.toFixed(2)} ETB withdrawal via ${channel} (${accountNumber})`,
      metadata: { amount, channel, account_number: accountNumber, available_after: updatedBalance.available_balance },
    });

    res.status(201).json({
      message: `Withdrawal request for ${amount.toFixed(2)} ETB submitted for Admin payout.`,
      withdrawal: inserted[0],
      balance: updatedBalance,
    });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    next(err);
  } finally {
    client.release();
  }
};

// ─── GET /api/author/public/:id ──────────────────────────────────────────────
const getPublicAuthorProfile = async (req, res, next) => {
  try {
    const authorId = parseInt(req.params.id, 10);
    if (!Number.isInteger(authorId) || authorId <= 0) {
      res.status(400);
      throw new Error('Invalid author ID');
    }

    const userRes = await db.query(
      `SELECT id, username, avatar_url, bio,
              COALESCE(fayda_verified, FALSE) AS fayda_verified,
              created_at
       FROM users
       WHERE id = $1`,
      [authorId]
    );
    if (userRes.rows.length === 0) {
      res.status(404);
      throw new Error('Author not found');
    }

    const booksRes = await db.query(
      `SELECT b.id, b.title, b.cover_image_url, b.price, b.is_free, b.language, b.genre, b.published_at,
              COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0.0) AS avg_rating,
              COUNT(DISTINCT r.id)::int AS review_count
       FROM books b
       LEFT JOIN reviews r ON b.id = r.book_id
       WHERE b.author_id = $1 AND (b.copyright_status = 'APPROVED' OR b.copyright_status IS NULL)
       GROUP BY b.id
       ORDER BY b.published_at DESC`,
      [authorId]
    );

    res.json({
      ...userRes.rows[0],
      total_books: booksRes.rows.length,
      books: booksRes.rows,
    });
  } catch (err) { next(err); }
};

// ─── PUT /api/author/profile-info ────────────────────────────────────────────
const updateAuthorProfileInfo = async (req, res, next) => {
  try {
    const { avatar_url, bio } = req.body;
    const cleanAvatar = typeof avatar_url === 'string' ? avatar_url.trim() : null;
    const cleanBio = typeof bio === 'string' ? bio.trim() : null;

    const userRes = await db.query(
      `UPDATE users
       SET avatar_url = CASE WHEN $1::text IS NOT NULL THEN NULLIF($1::text, '') ELSE avatar_url END,
           bio = CASE WHEN $2::text IS NOT NULL THEN $2::text ELSE bio END
       WHERE id = $3
       RETURNING id, username, email, role, avatar_url, bio, is_profile_completed`,
      [cleanAvatar, cleanBio, req.user.id]
    );

    res.json({
      message: 'Author profile updated!',
      profile: userRes.rows[0],
    });
  } catch (err) { next(err); }
};

module.exports = {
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
};
