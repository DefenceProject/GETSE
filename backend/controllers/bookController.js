const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const { verifyCopyrightAndEipa, verifyGovernmentBook } = require('../services/copyrightService');
const { createNotification } = require('./notificationController');
const { logAudit } = require('../services/auditService');

// @desc    Get all published books / Search books
// @route   GET /api/books
// @access  Public
const getBooks = async (req, res, next) => {
  try {
    const { search, language, genre, author_id, include_pending, is_free, book_type, is_government, page = 1, limit = 12 } = req.query;
    const offset = (page - 1) * limit;

    let query = `
      SELECT b.id, b.title, b.description, b.cover_image_url, b.price, b.base_price, b.tax_amount, b.language, b.genre,
             b.audio_url, b.book_type, b.audio_duration, b.is_free,
             b.is_government_book, b.gov_institution, b.gov_verified,
             b.published_at, b.copyright_status, b.copyright_score, 
             b.eipa_reg_number, b.eipa_status, b.eipa_doc_url,
             u.username AS author_name, u.id AS author_id,
             u.avatar_url AS author_avatar_url, u.bio AS author_bio,
             COALESCE(u.fayda_verified, FALSE) AS author_fayda_verified,
             COUNT(DISTINCT p.id)::int AS total_purchases,
             COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0.0) AS avg_rating,
             COUNT(DISTINCT r.id)::int AS review_count
      FROM books b
      JOIN users u ON b.author_id = u.id
      LEFT JOIN purchases p ON b.id = p.book_id
      LEFT JOIN reviews r ON b.id = r.book_id
      WHERE 1=1
    `;
    const params = [];

    // Filter by copyright status: public catalog only shows APPROVED books
    if (!author_id) {
      query += ` AND (b.copyright_status = 'APPROVED' OR b.copyright_status IS NULL)`;
    }

    if (search) {
      params.push(`%${search}%`);
      query += ` AND (b.title ILIKE $${params.length} OR b.description ILIKE $${params.length} OR u.username ILIKE $${params.length})`;
    }
    if (language) {
      params.push(language);
      query += ` AND b.language = $${params.length}`;
    }
    if (genre && genre !== 'ALL') {
      params.push(genre);
      query += ` AND b.genre = $${params.length}`;
    }
    if (is_free === 'true' || is_free === '1') {
      query += ` AND (b.is_free = TRUE OR b.price <= 0)`;
    }
    if (is_government === 'true' || is_government === '1') {
      query += ` AND b.is_government_book = TRUE`;
    }
    if (book_type && book_type !== 'ALL') {
      if (book_type === 'AUDIOBOOK') {
        query += ` AND (b.book_type = 'AUDIOBOOK' OR b.audio_url IS NOT NULL)`;
      } else if (book_type === 'EBOOK') {
        query += ` AND (b.book_type = 'EBOOK' OR b.book_type IS NULL)`;
      }
    }
    if (author_id) {
      params.push(author_id);
      query += ` AND b.author_id = $${params.length}`;
    }

    query += ` GROUP BY b.id, u.username, u.id, u.avatar_url, u.bio, u.fayda_verified ORDER BY b.published_at DESC`;

    params.push(limit);
    query += ` LIMIT $${params.length}`;
    params.push(offset);
    query += ` OFFSET $${params.length}`;

    const { rows } = await db.query(query, params);
    res.json(rows);
  } catch (error) {
    next(error);
  }
};

// @desc    Get single book by ID
// @route   GET /api/books/:id
// @access  Public
const getBookById = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT b.*, u.username AS author_name,
              u.avatar_url AS author_avatar_url, u.bio AS author_bio,
              COALESCE(u.fayda_verified, FALSE) AS author_fayda_verified,
              COUNT(DISTINCT p.id)::int AS total_purchases,
              COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0.0) AS avg_rating,
              COUNT(DISTINCT r.id)::int AS review_count
       FROM books b 
       JOIN users u ON b.author_id = u.id
       LEFT JOIN purchases p ON b.id = p.book_id
       LEFT JOIN reviews r ON b.id = r.book_id
       WHERE b.id = $1
       GROUP BY b.id, u.username, u.avatar_url, u.bio, u.fayda_verified`,
      [req.params.id]
    );
    if (rows.length === 0) {
      res.status(404);
      throw new Error('Book not found');
    }

    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
};

// @desc    Pre-flight Copyright & EIPA check before submitting
// @route   POST /api/books/check-copyright
// @access  Private (Author, Admin)
const checkCopyrightPreflight = async (req, res, next) => {
  try {
    const { title, description, file_url, eipa_reg_number, eipa_doc_url, currentBookId, is_government_book, gov_institution, is_free, price } = req.body;
    const isFreePreflight = is_free !== undefined ? Boolean(is_free) : (price !== undefined ? parseFloat(price || 0) <= 0 : false);
    if (is_government_book) {
      const govReport = await verifyGovernmentBook({
        title,
        description,
        file_url,
        gov_institution,
      });
      const checks = {
        copyright_infringement: { label: 'Government Origin Verification', status: govReport.verified ? 'PASS' : 'FLAGGED', findings: govReport.verified ? [] : [govReport.reason] },
        title_description_content_match: {
          label: 'Title, Description & Content Match',
          status: (govReport.title_content_match_pct === 0 || (govReport.description_content_match_pct !== undefined && govReport.description_content_match_pct < 20)) ? 'FLAGGED' : (govReport.verified ? 'PASS' : 'FLAGGED'),
          findings: govReport.verified ? [] : [govReport.reason],
        },
      };
      return res.json({
        is_government_book: true,
        gov_verified: govReport.verified,
        gov_institution: govReport.institution,
        matched_markers: govReport.matched_markers,
        copyright_status: govReport.verified ? 'PENDING' : 'FLAGGED',
        copyright_score: govReport.verified ? 0 : 85,
        eipa_status: govReport.verified ? 'GOV_EXEMPT' : 'EIPA_PENDING',
        content_hash: govReport.content_hash,
        title_similarity_pct: 0,
        description_similarity_pct: 0,
        manuscript_similarity_pct: 0,
        title_content_match_pct: govReport.title_content_match_pct ?? (govReport.verified ? 100 : 0),
        description_content_match_pct: govReport.description_content_match_pct ?? (govReport.verified ? 100 : 0),
        checks,
        flag_reasons: [govReport.reason],
        is_flagged: !govReport.verified,
        is_safe: govReport.verified,
      });
    }

    const report = await verifyCopyrightAndEipa({
      title,
      description,
      file_url,
      eipa_reg_number,
      eipa_doc_url,
      author_id: req.user.id,
      currentBookId,
      is_free: isFreePreflight,
    });
    res.json(report);
  } catch (error) {
    next(error);
  }
};

// @desc    Get global market price limit and tax rate set by Admin
// @route   GET /api/books/market-policy
// @access  Public
const getMarketPolicy = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT max_book_price, tax_rate_pct FROM platform_settings LIMIT 1');
    const cfg = rows[0] || {};
    res.json({
      max_book_price: parseFloat(cfg.max_book_price || 500),
      tax_rate_pct: parseFloat(cfg.tax_rate_pct || 15),
    });
  } catch (error) {
    next(error);
  }
};

const computeBookPricingPolicy = async (rawPrice, isFreeFlag) => {
  const isFreeBook = Boolean(isFreeFlag) || parseFloat(rawPrice || 0) <= 0;
  const rawBasePrice = isFreeBook ? 0.0 : parseFloat(rawPrice || 0);

  const { rows: policyRows } = await db.query('SELECT max_book_price, tax_rate_pct FROM platform_settings LIMIT 1');
  const maxBookPrice = parseFloat(policyRows[0]?.max_book_price || 500);
  const taxRatePct = parseFloat(policyRows[0]?.tax_rate_pct || 15);

  if (!isFreeBook) {
    if (isNaN(rawBasePrice) || rawBasePrice <= 0) {
      const err = new Error('Please enter a valid positive base price in ETB.');
      err.statusCode = 400;
      throw err;
    }
    if (rawBasePrice > maxBookPrice) {
      const err = new Error(`Price Limit Exceeded: Your base price (${rawBasePrice.toFixed(2)} ETB) cannot exceed the Admin market limit of ${maxBookPrice.toFixed(0)} ETB.`);
      err.statusCode = 400;
      throw err;
    }
  }

  const taxAmount = isFreeBook ? 0.0 : parseFloat((rawBasePrice * (taxRatePct / 100)).toFixed(2));
  const finalPrice = isFreeBook ? 0.0 : parseFloat((rawBasePrice + taxAmount).toFixed(2));
  return { isFreeBook, rawBasePrice, maxBookPrice, taxRatePct, taxAmount, finalPrice };
};

// @desc    Create a new book (Author only)
// @route   POST /api/books
// @access  Private (Author, Admin)
const createBook = async (req, res, next) => {
  try {
    const {
      title,
      description,
      cover_image_url,
      file_url,
      audio_url,
      book_type,
      audio_duration,
      is_free,
      patent_url,
      price,
      language,
      genre,
      eipa_reg_number,
      eipa_doc_url,
      is_government_book,
      gov_institution
    } = req.body;

    const isGovBook = Boolean(is_government_book);

    // Enforce payment setup: author MUST have both CBE account and Telebirr phone
    const payCheck = await db.query(
      'SELECT cbe_account, telebirr_phone FROM author_payment_settings WHERE user_id = $1',
      [req.user.id]
    );
    const paySettings = payCheck.rows[0];
    if (!paySettings || !paySettings.cbe_account?.trim() || !paySettings.telebirr_phone?.trim()) {
      res.status(403);
      throw new Error('Payment Accounts Required: You cannot publish a book until you provide both your CBE Bank Account number and Telebirr phone number in your profile.');
    }

    // Enforce book genre
    if (!genre || !genre.trim()) {
      res.status(400);
      throw new Error('Book genre is required. Please choose or specify a genre.');
    }

    const effectiveEipaDoc = isGovBook ? '' : (eipa_doc_url || patent_url || '').trim();
    if (!isGovBook && !effectiveEipaDoc) {
      res.status(400);
      throw new Error('Copyright Documentation Required: You must upload or provide a valid copyright/EIPA document before publishing.');
    }

    let pricing;
    try {
      pricing = await computeBookPricingPolicy(price, is_free);
    } catch (policyErr) {
      res.status(policyErr.statusCode || 400);
      throw policyErr;
    }
    const { isFreeBook, rawBasePrice, taxRatePct, taxAmount, finalPrice } = pricing;

    const finalBookType = book_type || (audio_url ? 'AUDIOBOOK' : 'EBOOK');
    const finalFileUrl = file_url || audio_url || '';

    if (!title || (!finalFileUrl && !audio_url)) {
      res.status(400);
      throw new Error('Title and a Book file (PDF or Audio) are required');
    }

    // Either verify Government (National) origin OR run full copyright & EIPA verification
    let audit = null;
    let verifiedGovInstitution = null;
    let isGovVerified = false;

    if (isGovBook) {
      const govCheck = await verifyGovernmentBook({
        title,
        description,
        file_url: finalFileUrl,
        gov_institution,
      });
      isGovVerified = Boolean(govCheck.verified);
      verifiedGovInstitution = govCheck.institution;
      audit = {
        copyright_status: govCheck.verified ? 'PENDING' : 'FLAGGED',
        copyright_score: govCheck.verified ? 0 : 85,
        eipa_status: govCheck.verified ? 'GOV_EXEMPT' : 'EIPA_PENDING',
        eipa_reg_number: null,
        content_hash: govCheck.content_hash,
        manuscript_text_hash: govCheck.manuscript_text_hash || null,
        manuscript_fingerprint: govCheck.manuscript_fingerprint || [],
        title_content_match_pct: govCheck.title_content_match_pct ?? (govCheck.verified ? 100 : 0),
        description_content_match_pct: govCheck.description_content_match_pct ?? (govCheck.verified ? 100 : 0),
        is_government_book: true,
        gov_verified: Boolean(govCheck.verified),
        gov_institution: govCheck.institution,
        matched_markers: govCheck.matched_markers,
        checks: {
          copyright_infringement: { label: 'Government Origin Verification', status: govCheck.verified ? 'PASS' : 'FLAGGED', findings: govCheck.verified ? [] : [govCheck.reason] },
          title_description_content_match: { label: 'Title, Description & Content Match', status: govCheck.verified ? 'PASS' : 'FLAGGED', findings: govCheck.verified ? [] : [govCheck.reason] },
        },
        flag_reasons: [govCheck.reason],
      };
    } else {
      audit = await verifyCopyrightAndEipa({
        title,
        description,
        file_url: finalFileUrl,
        eipa_reg_number,
        eipa_doc_url: effectiveEipaDoc,
        author_id: req.user.id,
        is_free: isFreeBook,
      });
    }

    const { rows } = await db.query(
      `INSERT INTO books (
        author_id, title, description, cover_image_url, file_url, patent_url, price, base_price, tax_amount, language, genre,
        copyright_status, copyright_score, copyright_details, content_hash, manuscript_text_hash, manuscript_fingerprint,
        eipa_reg_number, eipa_status, eipa_doc_url,
        audio_url, book_type, audio_duration, is_free, is_government_book, gov_institution, gov_verified
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27) RETURNING *`,
      [
        req.user.id,
        title,
        description,
        cover_image_url,
        finalFileUrl,
        isGovBook ? null : (patent_url || effectiveEipaDoc),
        finalPrice,
        rawBasePrice,
        taxAmount,
        language || 'Amharic',
        genre.trim(),
        audit.copyright_status,
        audit.copyright_score,
        JSON.stringify(audit),
        audit.content_hash,
        audit.manuscript_text_hash || null,
        JSON.stringify(audit.manuscript_fingerprint || []),
        isGovBook ? null : audit.eipa_reg_number,
        audit.eipa_status,
        isGovBook ? null : effectiveEipaDoc,
        audio_url || null,
        finalBookType,
        parseInt(audio_duration || 0),
        isFreeBook,
        isGovBook,
        verifiedGovInstitution,
        isGovVerified
      ]
    );

    const createdBook = rows[0];
    const isFlagged = audit.copyright_status === 'FLAGGED';

    await createNotification(
      req.user.id,
      isFlagged
        ? '🚩 Submission Flagged — Pending Admin Review'
        : '⏳ Submission Received — Pending Admin Approval',
      isFlagged
        ? `"${title}" completed automated content checking and was FLAGGED (${audit.flag_reasons?.[0] || 'Requires Admin review'}). It is now in the Admin Pending Books queue where an admin can approve or block it.`
        : `"${title}" passed automated content checking (copyright, authorship, repetition, online sources, and similarity) and is now in the Admin Pending Books queue. It will go live once approved by an admin.`,
      isFlagged ? 'warning' : 'info'
    );

    try {
      const { rows: admins } = await db.query("SELECT id FROM users WHERE role = 'ADMIN'");
      for (const adm of admins) {
        await createNotification(
          adm.id,
          isFlagged ? '🚩 Flagged Book Pending Admin Review' : '📋 New Book Pending Approval',
          `${isFreeBook ? 'Free' : 'Paid'} book "${title}" was submitted (${isFlagged ? `FLAGGED - Risk ${audit.copyright_score}%` : 'Automated checks passed'}). Review in Admin → Pending Books to approve or block.`,
          isFlagged ? 'warning' : 'info'
        );
      }
    } catch (_) {}

    await logAudit({
      section: 'BOOKS',
      action: 'BOOK_SUBMITTED',
      req,
      targetType: 'book',
      targetId: createdBook.id,
      summary: `${req.user.username} submitted "${title}" (${finalBookType}, ${isFreeBook ? 'Free' : `${finalPrice} ETB`}, status: ${audit.copyright_status})`,
      metadata: {
        book_id: createdBook.id,
        book_type: finalBookType,
        price: finalPrice,
        copyright_status: audit.copyright_status,
        eipa_status: audit.eipa_status,
        is_government_book: isGovBook,
      },
    });

    res.status(201).json({
      ...createdBook,
      audit
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a book (Author only — own books)
// @route   PUT /api/books/:id
// @access  Private (Author, Admin)
const updateBook = async (req, res, next) => {
  try {
    const { rows: existing } = await db.query('SELECT * FROM books WHERE id = $1', [req.params.id]);
    if (existing.length === 0) {
      res.status(404);
      throw new Error('Book not found');
    }
    if (existing[0].author_id !== req.user.id && req.user.role !== 'ADMIN') {
      res.status(403);
      throw new Error('Not authorized to update this book');
    }
    const {
      title,
      description,
      cover_image_url,
      file_url,
      patent_url,
      price,
      is_free,
      language,
      genre,
      eipa_reg_number,
      eipa_doc_url
    } = req.body;

    const prev = existing[0];
    const nextTitle = title !== undefined ? title : prev.title;
    const nextDescription = description !== undefined ? description : prev.description;
    const nextFileUrl = file_url !== undefined ? file_url : prev.file_url;
    const nextEipaReg = eipa_reg_number !== undefined ? eipa_reg_number : prev.eipa_reg_number;
    const nextEipaDoc = eipa_doc_url !== undefined ? eipa_doc_url : prev.eipa_doc_url;

    let updatedPrice = prev.price;
    let updatedBasePrice = prev.base_price;
    let updatedTaxAmount = prev.tax_amount;

    if (price !== undefined || is_free !== undefined) {
      try {
        const pricing = await computeBookPricingPolicy(
          price !== undefined ? price : prev.base_price || prev.price,
          is_free !== undefined ? is_free : prev.is_free
        );
        updatedPrice = pricing.finalPrice;
        updatedBasePrice = pricing.rawBasePrice;
        updatedTaxAmount = pricing.taxAmount;
      } catch (policyErr) {
        res.status(policyErr.statusCode || 400);
        throw policyErr;
      }
    }

    const coreContentChanged =
      nextTitle !== prev.title ||
      nextDescription !== prev.description ||
      nextFileUrl !== prev.file_url ||
      nextEipaReg !== prev.eipa_reg_number ||
      nextEipaDoc !== prev.eipa_doc_url;

    let nextCopyrightStatus = prev.copyright_status;
    let nextCopyrightScore = prev.copyright_score;
    let nextCopyrightDetails = prev.copyright_details;
    let nextContentHash = prev.content_hash;
    let nextTextHash = prev.manuscript_text_hash;
    let nextFingerprint = prev.manuscript_fingerprint;
    let nextEipaStatus = prev.eipa_status;

    // Re-run automated content & title/description/content consistency check whenever core book data changes by author
    if (req.user.role !== 'ADMIN' && coreContentChanged) {
      if (prev.is_government_book) {
        const govCheck = await verifyGovernmentBook({
          title: nextTitle,
          description: nextDescription,
          file_url: nextFileUrl,
          gov_institution: prev.gov_institution || '',
        });
        nextCopyrightStatus = govCheck.verified ? 'PENDING' : 'FLAGGED';
        nextCopyrightScore = govCheck.verified ? 0 : 85;
        nextEipaStatus = govCheck.verified ? 'GOV_EXEMPT' : 'EIPA_PENDING';
        nextContentHash = govCheck.content_hash || prev.content_hash;
        nextTextHash = govCheck.manuscript_text_hash || prev.manuscript_text_hash;
        nextFingerprint = govCheck.manuscript_fingerprint || prev.manuscript_fingerprint;
        nextCopyrightDetails = JSON.stringify({
          copyright_status: nextCopyrightStatus,
          copyright_score: nextCopyrightScore,
          title_content_match_pct: govCheck.title_content_match_pct ?? (govCheck.verified ? 100 : 0),
          description_content_match_pct: govCheck.description_content_match_pct ?? (govCheck.verified ? 100 : 0),
          flag_reasons: [govCheck.reason],
        });
      } else {
        const audit = await verifyCopyrightAndEipa({
          title: nextTitle,
          description: nextDescription,
          file_url: nextFileUrl,
          eipa_reg_number: nextEipaReg,
          eipa_doc_url: nextEipaDoc || prev.patent_url,
          author_id: prev.author_id,
          currentBookId: prev.id,
          is_free: Boolean(is_free !== undefined ? is_free : prev.is_free) || updatedPrice <= 0,
        });
        nextCopyrightStatus = audit.copyright_status;
        nextCopyrightScore = audit.copyright_score;
        nextCopyrightDetails = JSON.stringify(audit);
        nextContentHash = audit.content_hash || prev.content_hash;
        nextTextHash = audit.manuscript_text_hash || prev.manuscript_text_hash;
        nextFingerprint = JSON.stringify(audit.manuscript_fingerprint || []);
        nextEipaStatus = audit.eipa_status;
      }
    }

    const { rows } = await db.query(
      `UPDATE books 
       SET title=$1, description=$2, cover_image_url=$3, file_url=$4, patent_url=$5,
           price=$6, base_price=$7, tax_amount=$8, language=$9, genre=$10,
           eipa_reg_number=$11, eipa_doc_url=$12,
           copyright_status=$13, copyright_score=$14, copyright_details=$15,
           content_hash=$16, manuscript_text_hash=$17, manuscript_fingerprint=$18, eipa_status=$19
       WHERE id=$20 RETURNING *`,
      [
        nextTitle,
        nextDescription,
        cover_image_url || prev.cover_image_url,
        nextFileUrl,
        patent_url || prev.patent_url,
        updatedPrice,
        updatedBasePrice,
        updatedTaxAmount,
        language || prev.language,
        genre ? genre.trim() : prev.genre,
        nextEipaReg,
        nextEipaDoc,
        nextCopyrightStatus,
        nextCopyrightScore,
        typeof nextCopyrightDetails === 'string' ? nextCopyrightDetails : JSON.stringify(nextCopyrightDetails || {}),
        nextContentHash,
        nextTextHash,
        typeof nextFingerprint === 'string' ? nextFingerprint : JSON.stringify(nextFingerprint || []),
        nextEipaStatus,
        req.params.id,
      ]
    );
    await logAudit({
      section: 'BOOKS',
      action: 'BOOK_UPDATED',
      req,
      targetType: 'book',
      targetId: req.params.id,
      summary: `${req.user.username} updated "${nextTitle}" (Book #${req.params.id})`,
      metadata: { book_id: req.params.id, price: updatedPrice, copyright_status: nextCopyrightStatus },
    });

    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a book
// @route   DELETE /api/books/:id
// @access  Private (Author own books, Admin)
const deleteBook = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM books WHERE id = $1', [req.params.id]);
    if (rows.length === 0) {
      res.status(404);
      throw new Error('Book not found');
    }
    if (rows[0].author_id !== req.user.id && req.user.role !== 'ADMIN') {
      res.status(403);
      throw new Error('Not authorized to delete this book');
    }
    await db.query('DELETE FROM books WHERE id = $1', [req.params.id]);
    await logAudit({
      section: 'BOOKS',
      action: 'BOOK_DELETED',
      req,
      targetType: 'book',
      targetId: req.params.id,
      summary: `${req.user.username} deleted book "${rows[0].title}" (#${req.params.id})`,
      metadata: { book_id: req.params.id, title: rows[0].title },
    });
    res.json({ message: 'Book removed' });
  } catch (error) {
    next(error);
  }
};

// @desc    Stream book file inline for protected in-app reading (no attachment download for paid books)
// @route   GET /api/books/:id/read
// @access  Private (Reader who bought it, Author who wrote it, Admin, or Free book)
const streamBookFile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const userRole = req.user.role;
    const bookId = req.params.id;

    const { rows: bookRows } = await db.query('SELECT * FROM books WHERE id = $1', [bookId]);
    if (bookRows.length === 0) {
      res.status(404);
      throw new Error('Book not found');
    }
    const book = bookRows[0];
    const isFreeBook = Boolean(book.is_free) || parseFloat(book.price || 0) <= 0;

    if (book.copyright_status && book.copyright_status !== 'APPROVED' && userRole !== 'ADMIN' && book.author_id !== userId) {
      res.status(403);
      throw new Error('This book is pending admin approval or has been blocked.');
    }

    let isAuthorized = false;
    if (isFreeBook || userRole === 'ADMIN' || book.author_id === userId) {
      isAuthorized = true;
    } else {
      const { rows: purchaseRows } = await db.query('SELECT * FROM purchases WHERE book_id = $1 AND user_id = $2', [bookId, userId]);
      if (purchaseRows.length > 0) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      res.status(403);
      throw new Error('You must purchase this book to read it');
    }

    // Stream local PDF inline with strict no-store headers (no attachment download)
    if (book.file_url && book.file_url.includes('/uploads/pdfs/')) {
      const filename = path.basename(book.file_url.split('?')[0]);
      const localPath = path.join(__dirname, '..', 'uploads', 'pdfs', filename);
      if (!fs.existsSync(localPath)) {
        res.status(404);
        throw new Error('Book PDF file was not found on the server.');
      }
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-GETSE-DRM', isFreeBook ? 'FREE' : 'PAID-NO-DOWNLOAD');
      await logAudit({
        section: 'BOOKS',
        action: 'BOOK_READ_STREAMED',
        req,
        targetType: 'book',
        targetId: book.id,
        summary: `${req.user.username} opened "${book.title}" in protected reader`,
        metadata: { book_id: book.id, is_free: isFreeBook },
      });
      return res.sendFile(localPath);
    }

    if (!book.file_url) {
      res.status(404);
      throw new Error('No PDF file URL is attached to this book.');
    }

    const reqOrigin = `${req.protocol}://${req.get('host')}`;
    const targetUrl = book.file_url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, reqOrigin);
    res.redirect(targetUrl);
  } catch (error) {
    next(error);
  }
};

// @desc    Download book file (FREE books only — both authors and readers cannot download paid books)
// @route   GET /api/books/:id/download
// @access  Private (Free books only)
const downloadBook = async (req, res, next) => {
  try {
    const bookId = req.params.id;

    const { rows: bookRows } = await db.query('SELECT * FROM books WHERE id = $1', [bookId]);
    if (bookRows.length === 0) {
      res.status(404);
      throw new Error('Book not found');
    }
    const book = bookRows[0];
    const isFreeBook = Boolean(book.is_free) || parseFloat(book.price || 0) <= 0;

    if (book.copyright_status && book.copyright_status !== 'APPROVED' && req.user.role !== 'ADMIN' && book.author_id !== req.user.id) {
      res.status(403);
      throw new Error('This book is pending admin approval or has been blocked.');
    }

    if (!isFreeBook) {
      res.status(403);
      throw new Error('Downloading is available for free books only. Paid books cannot be downloaded by authors or readers.');
    }

    if (book.file_url && book.file_url.includes('/uploads/pdfs/')) {
      const filename = path.basename(book.file_url.split('?')[0]);
      const localPath = path.join(__dirname, '..', 'uploads', 'pdfs', filename);
      if (!fs.existsSync(localPath)) {
        res.status(404);
        throw new Error('Book PDF file was not found on the server.');
      }
      const safeAsciiName = String(book.title || 'book')
        .replace(/[^\x20-\x7E]/g, '_')
        .replace(/[\\/:*?"<>|]/g, '_')
        .trim() || `book_${book.id}`;
      await logAudit({
        section: 'BOOKS',
        action: 'FREE_BOOK_DOWNLOADED',
        req,
        targetType: 'book',
        targetId: book.id,
        summary: `${req.user.username} downloaded free book "${book.title}"`,
        metadata: { book_id: book.id },
      });
      return res.download(localPath, `${safeAsciiName}.pdf`);
    }

    if (!book.file_url) {
      res.status(404);
      throw new Error('No PDF file URL is attached to this book.');
    }

    const reqOrigin = `${req.protocol}://${req.get('host')}`;
    const targetUrl = book.file_url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, reqOrigin);
    res.redirect(targetUrl);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getBooks,
  getMarketPolicy,
  getBookById,
  checkCopyrightPreflight,
  createBook,
  updateBook,
  deleteBook,
  streamBookFile,
  downloadBook
};
