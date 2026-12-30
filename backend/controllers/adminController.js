const db = require('../config/db');
const { createNotification } = require('./notificationController');
const { initiateChapaPayout, hasLiveChapaKey } = require('../services/chapaService');
const { logAudit } = require('../services/auditService');

// ─── TREASURY & PLATFORM SETTINGS ────────────────────────────────────────────

// @desc    Get platform treasury info + financial summary
// @route   GET /api/admin/treasury
// @access  Private/Admin
const getPlatformTreasury = async (req, res, next) => {
  try {
    const { rows: settings } = await db.query('SELECT * FROM platform_settings LIMIT 1');
    const cfg = settings[0] || {};

    const { rows: fin } = await db.query(`
      SELECT
        COALESCE(SUM(amount), 0)        AS gross_volume,
        COALESCE(SUM(admin_amount), 0)  AS total_commission,
        COALESCE(SUM(author_amount), 0) AS total_royalties,
        COUNT(*)                        AS total_transactions,
        COUNT(*) FILTER (WHERE provider = 'TELEBIRR') AS telebirr_count,
        COUNT(*) FILTER (WHERE provider = 'CBE')      AS cbe_count,
        COALESCE(SUM(amount) FILTER (WHERE provider = 'TELEBIRR'), 0) AS telebirr_volume,
        COALESCE(SUM(amount) FILTER (WHERE provider = 'CBE'), 0)      AS cbe_volume,
        COALESCE(SUM(admin_amount) FILTER (WHERE provider = 'TELEBIRR'), 0) AS telebirr_commission,
        COALESCE(SUM(admin_amount) FILTER (WHERE provider = 'CBE'), 0)      AS cbe_commission
      FROM payments WHERE status = 'COMPLETED'
    `);

    res.json({
      settings: {
        cbe_account: cfg.cbe_account || '1000528841817',
        cbe_account_name: cfg.cbe_account_name || 'GETSE Platform',
        telebirr_phone: cfg.telebirr_phone || '0960595758',
        telebirr_merchant_name: cfg.telebirr_merchant_name || 'GETSE Marketplace',
        platform_commission_pct: parseFloat(cfg.platform_commission_pct || 7),
        max_book_price: parseFloat(cfg.max_book_price || 500),
        tax_rate_pct: parseFloat(cfg.tax_rate_pct || 15),
      },
      financials: {
        gross_volume: parseFloat(fin[0].gross_volume),
        total_commission: parseFloat(fin[0].total_commission),
        total_royalties: parseFloat(fin[0].total_royalties),
        total_transactions: parseInt(fin[0].total_transactions),
        telebirr_count: parseInt(fin[0].telebirr_count),
        cbe_count: parseInt(fin[0].cbe_count),
        telebirr_volume: parseFloat(fin[0].telebirr_volume),
        cbe_volume: parseFloat(fin[0].cbe_volume),
        telebirr_commission: parseFloat(fin[0].telebirr_commission),
        cbe_commission: parseFloat(fin[0].cbe_commission),
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update platform/org bank account settings
// @route   PUT /api/admin/treasury
// @access  Private/Admin
const updatePlatformSettings = async (req, res, next) => {
  try {
    const { cbe_account, cbe_account_name, telebirr_phone, telebirr_merchant_name, platform_commission_pct, max_book_price, tax_rate_pct } = req.body;
    const { rows } = await db.query(`
      UPDATE platform_settings SET
        cbe_account            = COALESCE($1, cbe_account),
        cbe_account_name       = COALESCE($2, cbe_account_name),
        telebirr_phone         = COALESCE($3, telebirr_phone),
        telebirr_merchant_name = COALESCE($4, telebirr_merchant_name),
        platform_commission_pct= COALESCE($5, platform_commission_pct),
        max_book_price         = COALESCE($6, max_book_price),
        tax_rate_pct           = COALESCE($7, tax_rate_pct),
        updated_at             = NOW()
      RETURNING *
    `, [
      cbe_account || null,
      cbe_account_name || null,
      telebirr_phone || null,
      telebirr_merchant_name || null,
      platform_commission_pct || null,
      max_book_price !== undefined && max_book_price !== '' ? parseFloat(max_book_price) : null,
      tax_rate_pct !== undefined && tax_rate_pct !== '' ? parseFloat(tax_rate_pct) : null,
    ]);
    if (rows.length === 0) { res.status(404); throw new Error('Platform settings not found'); }
    await logAudit({
      section: 'ADMIN',
      action: 'TREASURY_SETTINGS_UPDATED',
      req,
      targetType: 'settings',
      targetId: rows[0].id || 1,
      summary: `${req.user.username} updated platform treasury & pricing policy`,
      metadata: {
        platform_commission_pct: rows[0].platform_commission_pct,
        max_book_price: rows[0].max_book_price,
        tax_rate_pct: rows[0].tax_rate_pct,
      },
    });
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
};

// ─── READER COPYRIGHT REPORTS ─────────────────────────────────────────────────

// @desc    Get all reader copyright reports
// @route   GET /api/admin/copyright-reports
// @access  Private/Admin
const getCopyrightReports = async (req, res, next) => {
  try {
    const { rows } = await db.query(`
      SELECT cr.id, cr.reason, cr.description, cr.status, cr.admin_notes, cr.created_at, cr.resolved_at,
             b.id AS book_id, b.title AS book_title, b.cover_image_url AS book_cover,
             b.copyright_status AS book_copyright_status,
             ua.id AS author_id, ua.username AS author_name, ua.email AS author_email,
             ur.id AS reporter_id, ur.username AS reporter_name, ur.email AS reporter_email
      FROM copyright_reports cr
      JOIN books b ON cr.book_id = b.id
      JOIN users ua ON b.author_id = ua.id
      JOIN users ur ON cr.reporter_id = ur.id
      ORDER BY cr.created_at DESC
    `);
    res.json(rows);
  } catch (error) {
    next(error);
  }
};

// @desc    Resolve a reader copyright report (TAKE_DOWN or DISMISS)
// @route   PUT /api/admin/copyright-reports/:id
// @access  Private/Admin
const resolveCopyrightReport = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { action, admin_notes } = req.body;
    if (!['TAKE_DOWN', 'DISMISS'].includes(action)) {
      res.status(400); throw new Error('action must be TAKE_DOWN or DISMISS');
    }
    const { rows: rpts } = await db.query(`
      SELECT cr.*, b.title AS book_title, b.author_id,
             ua.username AS author_name, ur.username AS reporter_name
      FROM copyright_reports cr
      JOIN books b ON cr.book_id = b.id
      JOIN users ua ON b.author_id = ua.id
      JOIN users ur ON cr.reporter_id = ur.id
      WHERE cr.id = $1
    `, [id]);
    if (rpts.length === 0) { res.status(404); throw new Error('Report not found'); }
    const rpt = rpts[0];

    if (action === 'TAKE_DOWN') {
      await db.query(`UPDATE books SET copyright_status = 'REJECTED' WHERE id = $1`, [rpt.book_id]);
      await db.query(
        `UPDATE copyright_reports SET status = 'RESOLVED', admin_notes = $1, resolved_at = NOW() WHERE id = $2`,
        [admin_notes || null, id]
      );
      await createNotification(rpt.author_id, '🚫 Book Taken Down – Copyright Report',
        `Your book "${rpt.book_title}" was taken down following a reader copyright complaint. ${admin_notes ? `Admin note: ${admin_notes}` : 'Contact support if you believe this is an error.'}`,
        'warning');
      await createNotification(rpt.reporter_id, '✅ Copyright Report Resolved',
        `Your report for "${rpt.book_title}" was reviewed and the book has been taken down. Thank you for protecting authors' rights.`,
        'info');
    } else {
      await db.query(
        `UPDATE copyright_reports SET status = 'DISMISSED', admin_notes = $1, resolved_at = NOW() WHERE id = $2`,
        [admin_notes || null, id]
      );
      await createNotification(rpt.reporter_id, 'ℹ️ Copyright Report Dismissed',
        `Your report for "${rpt.book_title}" was reviewed and dismissed by our moderation team. ${admin_notes ? `Note: ${admin_notes}` : ''}`,
        'info');
    }
    const { rows: updated } = await db.query('SELECT * FROM copyright_reports WHERE id = $1', [id]);
    await logAudit({
      section: 'MODERATION',
      action: action === 'TAKE_DOWN' ? 'COPYRIGHT_REPORT_TAKEN_DOWN' : 'COPYRIGHT_REPORT_DISMISSED',
      status: action === 'TAKE_DOWN' ? 'WARNING' : 'SUCCESS',
      req,
      targetType: 'report',
      targetId: id,
      summary: `${req.user.username} ${action === 'TAKE_DOWN' ? 'took down' : 'dismissed report on'} "${rpt.book_title}" (Report #${id})`,
      metadata: { report_id: id, book_id: rpt.book_id, action, admin_notes: admin_notes || null },
    });
    res.json(updated[0]);
  } catch (error) {
    next(error);
  }
};

// @desc    Get all users (Admin)
// @route   GET /api/admin/users
// @access  Private/Admin
const getAllUsers = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT id, username, email, role, created_at FROM users ORDER BY created_at DESC'
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
};

// @desc    Get system-wide stats (Admin)
// @route   GET /api/admin/stats
// @access  Private/Admin
const getStats = async (req, res, next) => {
  try {
    const users = await db.query('SELECT COUNT(*) FROM users');
    const books = await db.query('SELECT COUNT(*) FROM books');
    const purchases = await db.query('SELECT COUNT(*) FROM purchases');
    const revenue = await db.query('SELECT COALESCE(SUM(b.price), 0) AS total_revenue FROM purchases p JOIN books b ON p.book_id = b.id');
    const paymentsCount = await db.query('SELECT COUNT(*) FROM payments');
    const telebirrCount = await db.query("SELECT COUNT(*) FROM payments WHERE provider = 'TELEBIRR'");
    const cbeCount = await db.query("SELECT COUNT(*) FROM payments WHERE provider = 'CBE'");

    const pendingBooks = await db.query("SELECT COUNT(*) FROM books WHERE copyright_status IN ('PENDING', 'FLAGGED')");
    const flaggedBooks = await db.query("SELECT COUNT(*) FROM books WHERE copyright_status = 'FLAGGED'");

    res.json({
      totalUsers: parseInt(users.rows[0].count),
      totalBooks: parseInt(books.rows[0].count),
      pendingBooks: parseInt(pendingBooks.rows[0].count),
      flaggedBooks: parseInt(flaggedBooks.rows[0].count),
      totalPurchases: parseInt(purchases.rows[0].count),
      totalRevenue: parseFloat(revenue.rows[0].total_revenue),
      totalPayments: parseInt(paymentsCount.rows[0].count),
      telebirrPayments: parseInt(telebirrCount.rows[0].count),
      cbePayments: parseInt(cbeCount.rows[0].count),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a user (Admin)
// @route   DELETE /api/admin/users/:id
// @access  Private/Admin
const deleteUser = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [req.params.id]);
    if (rows.length === 0) {
      res.status(404);
      throw new Error('User not found');
    }
    await db.query('DELETE FROM users WHERE id = $1', [req.params.id]);
    await logAudit({
      section: 'ADMIN',
      action: 'USER_DELETED',
      status: 'WARNING',
      req,
      targetType: 'user',
      targetId: req.params.id,
      summary: `${req.user.username} deleted user "${rows[0].username}" (${rows[0].email})`,
      metadata: { deleted_user_id: req.params.id, deleted_role: rows[0].role },
    });
    res.json({ message: 'User removed' });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all books for admin
// @route   GET /api/admin/books
// @access  Private/Admin
const getAllBooks = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT b.id, b.title, b.description, b.cover_image_url, b.file_url, b.patent_url,
              b.price, b.language, b.genre, b.is_free, b.published_at,
              b.copyright_status, b.copyright_score, b.copyright_details,
              b.eipa_reg_number, b.eipa_status, b.eipa_doc_url,
              b.admin_review_notes, b.reviewed_at,
              u.id as author_id, u.username as author_name, u.email as author_email,
              COUNT(p.id) AS total_purchases
       FROM books b
       JOIN users u ON b.author_id = u.id
       LEFT JOIN purchases p ON b.id = p.book_id
       GROUP BY b.id, u.id, u.username, u.email
       ORDER BY b.published_at DESC`
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
};

// @desc    Admin delete any book
// @route   DELETE /api/admin/books/:id
// @access  Private/Admin
const deleteAdminBook = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM books WHERE id = $1', [req.params.id]);
    if (rows.length === 0) {
      res.status(404);
      throw new Error('Book not found');
    }
    await db.query('DELETE FROM books WHERE id = $1', [req.params.id]);
    await logAudit({
      section: 'ADMIN',
      action: 'ADMIN_BOOK_DELETED',
      status: 'WARNING',
      req,
      targetType: 'book',
      targetId: req.params.id,
      summary: `${req.user.username} deleted book "${rows[0].title}" (#${req.params.id})`,
      metadata: { book_id: req.params.id, title: rows[0].title },
    });
    res.json({ message: 'Book removed by admin' });
  } catch (error) {
    next(error);
  }
};

// @desc    Update user role (Admin)
// @route   PUT /api/admin/users/:id/role
// @access  Private/Admin
const updateUserRole = async (req, res, next) => {
  try {
    const { role } = req.body;
    if (!['READER', 'AUTHOR', 'ADMIN'].includes(role)) {
      res.status(400);
      throw new Error('Invalid role');
    }
    const { rows } = await db.query('UPDATE users SET role = $1 WHERE id = $2 RETURNING id, username, email, role', [role, req.params.id]);
    if (rows.length === 0) {
      res.status(404);
      throw new Error('User not found');
    }
    await logAudit({
      section: 'ADMIN',
      action: 'USER_ROLE_UPDATED',
      req,
      targetType: 'user',
      targetId: req.params.id,
      summary: `${req.user.username} changed role of ${rows[0].username} to ${role}`,
      metadata: { user_id: req.params.id, new_role: role },
    });
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
};

const getAllPayments = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT p.id, p.amount,
              COALESCE(p.author_amount, ROUND(p.amount * 0.93, 2)) AS author_amount,
              COALESCE(p.admin_amount,  ROUND(p.amount * 0.07, 2)) AS admin_amount,
              p.provider, p.transaction_ref, p.status,
              COALESCE(p.payout_status, 'PENDING') AS payout_status,
              p.created_at,
              u.id AS user_id, u.username AS user_name, u.email AS user_email,
              b.id AS book_id, b.title AS book_title, b.cover_image_url AS book_cover,
              ba.id AS author_id, ba.username AS author_name,
              aps.cbe_account AS author_cbe_account,
              aps.telebirr_phone AS author_telebirr_phone
       FROM payments p
       LEFT JOIN users u ON p.user_id = u.id
       LEFT JOIN books b ON p.book_id = b.id
       LEFT JOIN users ba ON b.author_id = ba.id
       LEFT JOIN author_payment_settings aps ON ba.id = aps.user_id
       ORDER BY p.created_at DESC`
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
};


// @desc    Get Pending Books & Automated Content Moderation queue (Admin)
// @route   GET /api/admin/copyright-queue | GET /api/admin/pending-books
// @access  Private/Admin
const getCopyrightReviewQueue = async (req, res, next) => {
  try {
    const { status } = req.query; // 'PENDING_REVIEW', 'PENDING', 'FLAGGED', 'BLOCKED', 'REJECTED', 'APPROVED', or 'ALL'
    let query = `
      SELECT b.id, b.title, b.description, b.cover_image_url, b.file_url, b.patent_url,
             b.price, b.language, b.genre, b.is_free, b.book_type, b.published_at,
             b.copyright_status, b.copyright_score, b.copyright_details,
             b.eipa_reg_number, b.eipa_status, b.eipa_doc_url,
             b.is_government_book, b.gov_institution, b.gov_verified,
             b.admin_review_notes, b.reviewed_at,
             u.id as author_id, u.username as author_name, u.email as author_email,
             COALESCE(u.fayda_verified, FALSE) AS author_fayda_verified,
             u.fayda_verified_name, u.fayda_fan_masked
      FROM books b
      JOIN users u ON b.author_id = u.id
      WHERE 1=1
    `;
    const params = [];
    if (status === 'BLOCKED' || status === 'REJECTED') {
      query += ` AND b.copyright_status IN ('BLOCKED', 'REJECTED')`;
    } else if (status === 'PENDING_REVIEW') {
      query += ` AND b.copyright_status IN ('PENDING', 'FLAGGED')`;
    } else if (status && status !== 'ALL') {
      params.push(status);
      query += ` AND b.copyright_status = $${params.length}`;
    } else if (!status) {
      // Default: show pending & flagged books waiting for Admin decision
      query += ` AND b.copyright_status IN ('PENDING', 'FLAGGED')`;
    }
    query += ` ORDER BY CASE WHEN b.copyright_status = 'FLAGGED' THEN 0 WHEN b.copyright_status = 'PENDING' THEN 1 ELSE 2 END, b.published_at DESC`;
    const { rows } = await db.query(query, params);
    res.json(rows);
  } catch (error) {
    next(error);
  }
};

// @desc    Update copyright & publication status (Admin decision: Approve & Upload / Block)
// @route   PUT /api/admin/books/:id/copyright
// @access  Private/Admin
const updateCopyrightStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { copyright_status, eipa_status, admin_notes } = req.body;

    const validCopyrightStatuses = ['APPROVED', 'PENDING', 'FLAGGED', 'BLOCKED', 'REJECTED'];
    const validEipaStatuses = ['EIPA_VERIFIED', 'EIPA_PENDING', 'EIPA_REJECTED', 'EXEMPT', 'GOV_EXEMPT'];

    if (copyright_status && !validCopyrightStatuses.includes(copyright_status)) {
      res.status(400);
      throw new Error('Invalid copyright_status value');
    }
    if (eipa_status && !validEipaStatuses.includes(eipa_status)) {
      res.status(400);
      throw new Error('Invalid eipa_status value');
    }

    const { rows: existing } = await db.query(
      `SELECT b.*, u.username as author_name FROM books b JOIN users u ON b.author_id = u.id WHERE b.id = $1`,
      [id]
    );
    if (existing.length === 0) {
      res.status(404);
      throw new Error('Book not found');
    }
    const book = existing[0];

    const normalizedStatus = copyright_status === 'REJECTED' ? 'BLOCKED' : copyright_status;
    const updates = [];
    const params = [];

    if (normalizedStatus) {
      params.push(normalizedStatus);
      updates.push(`copyright_status = $${params.length}`);
    }
    if (eipa_status) {
      params.push(eipa_status);
      updates.push(`eipa_status = $${params.length}`);
    }

    params.push(req.user.id);
    updates.push(`reviewed_by = $${params.length}`);
    updates.push(`reviewed_at = NOW()`);

    if (admin_notes !== undefined) {
      params.push(admin_notes || null);
      updates.push(`admin_review_notes = $${params.length}`);

      const existing_details = book.copyright_details || {};
      params.push(JSON.stringify({ ...existing_details, admin_notes, reviewed_at: new Date().toISOString() }));
      updates.push(`copyright_details = $${params.length}`);
    }

    if (updates.length === 0) {
      res.status(400);
      throw new Error('No update fields provided');
    }

    params.push(id);
    const { rows } = await db.query(
      `UPDATE books SET ${updates.join(', ')} WHERE id = $${params.length} RETURNING *`,
      params
    );

    const finalStatus = normalizedStatus || book.copyright_status;
    const finalEipa = eipa_status || book.eipa_status;

    let notifTitle = '';
    let notifMsg = '';
    let notifType = 'info';

    if (finalStatus === 'APPROVED' && finalEipa === 'EIPA_VERIFIED') {
      notifTitle = '✅ Book Approved & Uploaded Live';
      notifMsg = `Your book "${book.title}" passed Admin content & EIPA review and is now uploaded and LIVE in the GETSE catalog!${admin_notes ? ` Admin note: ${admin_notes}` : ''}`;
      notifType = 'info';
    } else if (finalStatus === 'APPROVED') {
      notifTitle = '✅ Book Approved & Uploaded Live';
      notifMsg = `Your book "${book.title}" was approved by the Admin team and is now uploaded and LIVE in the GETSE catalog!${admin_notes ? ` Admin note: ${admin_notes}` : ''}`;
      notifType = 'info';
    } else if (finalStatus === 'BLOCKED' || finalStatus === 'REJECTED' || finalEipa === 'EIPA_REJECTED') {
      notifTitle = '🚫 Book Blocked by Admin Moderation';
      notifMsg = `Your book "${book.title}" was blocked after Admin content/copyright review.${admin_notes ? ` Reason: ${admin_notes}` : ' Please review our content & copyright policy before resubmitting.'}`;
      notifType = 'warning';
    } else if (finalStatus === 'FLAGGED' || finalStatus === 'PENDING') {
      notifTitle = '⏳ Book Under Admin Review';
      notifMsg = `Your book "${book.title}" is in the Admin pending review queue.${admin_notes ? ` Admin note: ${admin_notes}` : ''}`;
      notifType = 'warning';
    }

    if (notifTitle) {
      await createNotification(book.author_id, notifTitle, notifMsg, notifType);
    }

    await logAudit({
      section: 'MODERATION',
      action: `BOOK_MODERATION_${finalStatus}`,
      status: finalStatus === 'BLOCKED' ? 'WARNING' : 'SUCCESS',
      req,
      targetType: 'book',
      targetId: id,
      summary: `${req.user.username} set "${book.title}" moderation to ${finalStatus} (${finalEipa})`,
      metadata: { book_id: id, copyright_status: finalStatus, eipa_status: finalEipa, admin_notes: admin_notes || null },
    });

    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
};

// ─── AUTHOR WITHDRAWAL REQUESTS & PAYOUTS ───────────────────────────────────

// @desc    Get all author withdrawal requests (Admin)
// @route   GET /api/admin/withdrawals
// @access  Private/Admin
const getWithdrawals = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT w.*, u.username AS author_name, u.email AS author_email,
              aps.cbe_account, aps.telebirr_phone,
              adm.username AS processed_by_name
       FROM author_withdrawals w
       JOIN users u ON w.author_id = u.id
       LEFT JOIN author_payment_settings aps ON w.author_id = aps.user_id
       LEFT JOIN users adm ON w.processed_by = adm.id
       ORDER BY CASE WHEN w.status = 'PENDING' THEN 0 ELSE 1 END, w.created_at DESC`
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
};

// @desc    Process an author withdrawal (APPROVE_CHAPA | APPROVE_MANUAL | REJECT)
// @route   PUT /api/admin/withdrawals/:id
// @access  Private/Admin
const processWithdrawal = async (req, res, next) => {
  const client = await db.getClient();
  try {
    const id = parseInt(req.params.id, 10);
    const action = String(req.body.action || '').trim().toUpperCase();
    const adminNote = (req.body.admin_note || '').toString().trim() || null;
    const manualRef = (req.body.payout_ref || '').toString().trim() || null;

    if (!['APPROVE_CHAPA', 'APPROVE_MANUAL', 'REJECT'].includes(action)) {
      res.status(400);
      throw new Error('action must be APPROVE_CHAPA, APPROVE_MANUAL, or REJECT');
    }

    await client.query('BEGIN');
    const { rows: wRows } = await client.query(
      `SELECT w.*, u.username AS author_name
       FROM author_withdrawals w
       JOIN users u ON w.author_id = u.id
       WHERE w.id = $1 FOR UPDATE`,
      [id]
    );
    if (wRows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404);
      throw new Error('Withdrawal request not found');
    }

    const w = wRows[0];
    if (w.status !== 'PENDING') {
      await client.query('ROLLBACK');
      res.status(400);
      throw new Error(`Withdrawal is already ${w.status}`);
    }

    let updated;
    if (action === 'REJECT') {
      const { rows } = await client.query(
        `UPDATE author_withdrawals
         SET status = 'REJECTED', admin_note = $1, processed_by = $2, processed_at = NOW()
         WHERE id = $3 RETURNING *`,
        [adminNote, req.user.id, id]
      );
      updated = rows[0];
      await client.query('COMMIT');
      await createNotification(
        w.author_id,
        '⚠️ Withdrawal Request Rejected',
        `Your withdrawal request for ${parseFloat(w.amount).toFixed(2)} ETB via ${w.channel} was rejected${adminNote ? `: ${adminNote}` : '.'} The funds are back in your available balance.`,
        'warning'
      );
    } else if (action === 'APPROVE_MANUAL') {
      const ref = manualRef || `MANUAL-${w.channel}-${id}-${Date.now()}`;
      const { rows } = await client.query(
        `UPDATE author_withdrawals
         SET status = 'PAID', payout_method = 'MANUAL', payout_ref = $1, admin_note = $2, processed_by = $3, processed_at = NOW()
         WHERE id = $4 RETURNING *`,
        [ref, adminNote, req.user.id, id]
      );
      updated = rows[0];
      await client.query('COMMIT');
      await createNotification(
        w.author_id,
        '💸 Payout Sent!',
        `Your withdrawal of ${parseFloat(w.amount).toFixed(2)} ETB to ${w.channel} (${w.account_number}) was paid! Ref: ${ref}`,
        'success'
      );
    } else {
      // APPROVE_CHAPA
      if (!hasLiveChapaKey()) {
        await client.query('ROLLBACK');
        res.status(400);
        throw new Error('Chapa Sandbox/Live key is not active. Use Mark Paid (Manual) or enable Chapa API mode.');
      }

      const txRef = `GETSE-PAYOUT-${id}-${Date.now()}`;
      let chapaRes;
      try {
        chapaRes = await initiateChapaPayout({
          amount: parseFloat(w.amount),
          channel: w.channel,
          accountNumber: w.account_number,
          accountName: w.author_name || 'GETSE Author',
          txRef,
          reason: `GETSE Author Royalty Payout #${id}`,
        });
      } catch (chapaErr) {
        await client.query('ROLLBACK');
        const msg =
          chapaErr.response?.data?.message ||
          JSON.stringify(chapaErr.response?.data || chapaErr.message);
        res.status(502);
        throw new Error(`Chapa Payout failed: ${msg}. You can also settle manually via "Mark Paid (Manual)".`);
      }

      const { rows } = await client.query(
        `UPDATE author_withdrawals
         SET status = 'PAID', payout_method = 'CHAPA_PAYOUT', payout_ref = $1, chapa_reference = $2, admin_note = $3, processed_by = $4, processed_at = NOW()
         WHERE id = $5 RETURNING *`,
        [txRef, chapaRes.chapaReference, adminNote || `Chapa ${chapaRes.version} (${chapaRes.status})`, req.user.id, id]
      );
      updated = rows[0];
      await client.query('COMMIT');
      await createNotification(
        w.author_id,
        '💸 Chapa Payout Sent!',
        `Your withdrawal of ${parseFloat(w.amount).toFixed(2)} ETB to ${w.channel} (${w.account_number}) was disbursed via Chapa! Ref: ${txRef}`,
        'success'
      );
    }

    res.json({ message: `Withdrawal #${id} updated to ${updated.status}`, withdrawal: updated });

    await logAudit({
      section: 'WITHDRAWALS',
      action: `WITHDRAWAL_${action}`,
      status: action === 'REJECT' ? 'WARNING' : 'SUCCESS',
      req,
      targetType: 'withdrawal',
      targetId: id,
      summary: `${req.user.username} processed withdrawal #${id} for ${w.author_name} (${parseFloat(w.amount).toFixed(2)} ETB via ${w.channel}) → ${updated.status}`,
      metadata: { withdrawal_id: id, author_id: w.author_id, amount: parseFloat(w.amount), channel: w.channel, action, payout_ref: updated.payout_ref },
    });
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    next(error);
  } finally {
    client.release();
  }
};

// ─── CENTRALIZED SECTIONED AUDIT LOGS ───────────────────────────────────────

const buildAuditWhere = (query) => {
  const { section, status, role, search, date_from, date_to } = query || {};
  const clauses = ['1=1'];
  const params = [];

  if (section && section !== 'ALL') {
    params.push(String(section).toUpperCase());
    clauses.push(`section = $${params.length}`);
  }
  if (status && status !== 'ALL') {
    params.push(String(status).toUpperCase());
    clauses.push(`status = $${params.length}`);
  }
  if (role && role !== 'ALL') {
    params.push(String(role).toUpperCase());
    clauses.push(`actor_role = $${params.length}`);
  }
  if (date_from) {
    params.push(date_from);
    clauses.push(`created_at >= $${params.length}::date`);
  }
  if (date_to) {
    params.push(date_to);
    clauses.push(`created_at < ($${params.length}::date + INTERVAL '1 day')`);
  }
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    clauses.push(`(
      action ILIKE $${params.length}
      OR summary ILIKE $${params.length}
      OR COALESCE(actor_name, '') ILIKE $${params.length}
      OR COALESCE(actor_email, '') ILIKE $${params.length}
      OR COALESCE(target_id, '') ILIKE $${params.length}
      OR COALESCE(ip_address, '') ILIKE $${params.length}
      OR COALESCE(path, '') ILIKE $${params.length}
    )`);
  }

  return { whereSql: clauses.join(' AND '), params };
};

// @desc    Get sectioned audit logs with summary counts & filters (Admin)
// @route   GET /api/admin/audit-logs
// @access  Private/Admin
const getAuditLogs = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = (page - 1) * limit;

    const { whereSql, params } = buildAuditWhere(req.query);

    const [logsRes, countRes, sectionRes, statusRes] = await Promise.all([
      db.query(
        `SELECT * FROM audit_logs WHERE ${whereSql} ORDER BY created_at DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      db.query(`SELECT COUNT(*)::int AS total FROM audit_logs WHERE ${whereSql}`, params),
      db.query(`SELECT section, COUNT(*)::int AS count FROM audit_logs GROUP BY section ORDER BY count DESC`),
      db.query(`SELECT status, COUNT(*)::int AS count FROM audit_logs GROUP BY status`),
    ]);

    const sectionCounts = {};
    let totalAll = 0;
    for (const row of sectionRes.rows) {
      sectionCounts[row.section] = row.count;
      totalAll += row.count;
    }

    const statusCounts = {};
    for (const row of statusRes.rows) {
      statusCounts[row.status] = row.count;
    }

    const total = countRes.rows[0]?.total || 0;
    res.json({
      logs: logsRes.rows,
      total,
      totalAll,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      sectionCounts,
      statusCounts,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Export filtered audit logs as CSV (Admin)
// @route   GET /api/admin/audit-logs/export
// @access  Private/Admin
const exportAuditLogsCsv = async (req, res, next) => {
  try {
    const { whereSql, params } = buildAuditWhere(req.query);
    const { rows } = await db.query(
      `SELECT id, created_at, section, action, status, actor_id, actor_name, actor_email, actor_role, target_type, target_id, summary, ip_address, method, path, metadata
       FROM audit_logs
       WHERE ${whereSql}
       ORDER BY created_at DESC, id DESC
       LIMIT 2000`,
      params
    );

    const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const headers = ['ID', 'Timestamp', 'Section', 'Action', 'Status', 'ActorID', 'ActorName', 'ActorEmail', 'ActorRole', 'TargetType', 'TargetID', 'Summary', 'IP', 'Method', 'Path', 'Metadata'];
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push([
        r.id,
        r.created_at ? new Date(r.created_at).toISOString() : '',
        r.section,
        r.action,
        r.status,
        r.actor_id ?? '',
        r.actor_name ?? '',
        r.actor_email ?? '',
        r.actor_role ?? '',
        r.target_type ?? '',
        r.target_id ?? '',
        r.summary ?? '',
        r.ip_address ?? '',
        r.method ?? '',
        r.path ?? '',
        typeof r.metadata === 'object' ? JSON.stringify(r.metadata) : String(r.metadata ?? ''),
      ].map(csvCell).join(','));
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="getse-audit-logs-${Date.now()}.csv"`);
    res.send(lines.join('\n'));
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPlatformTreasury,
  updatePlatformSettings,
  getCopyrightReports,
  resolveCopyrightReport,
  getAllUsers,
  getStats,
  deleteUser,
  getAllBooks,
  deleteAdminBook,
  updateUserRole,
  getAllPayments,
  getCopyrightReviewQueue,
  updateCopyrightStatus,
  getWithdrawals,
  processWithdrawal,
  getAuditLogs,
  exportAuditLogsCsv,
};



