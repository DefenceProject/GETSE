const db = require('../config/db');
const { createNotification } = require('./notificationController');
const { logAudit } = require('../services/auditService');
const {
  getChapaBaseUrl,
  isExplicitTestMode,
  isV2Config,
  hasLiveChapaKey,
  isPublicHttpsUrl,
  initializeChapaPayment,
  verifyChapaPayment,
  verifyWebhookSignature,
} = require('../services/chapaService');

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const sanitizeNamePart = (value, fallback) => {
  const cleaned = String(value || fallback || 'Reader').replace(/[^a-zA-Z0-9 _-]/g, '').trim();
  return (cleaned || fallback).slice(0, 30);
};

const getPublicOrigin = (req) => {
  if (process.env.PUBLIC_API_URL) {
    return process.env.PUBLIC_API_URL.replace(/\/$/, '');
  }
  return `${req.protocol}://${req.get('host')}`;
};

const getChapaConfigStatus = (req, res) => {
  const key = (process.env.CHAPA_SECRET_KEY || '').trim();
  const configured = hasLiveChapaKey();
  const testMode = isExplicitTestMode();
  const v2 = isV2Config();
  const looksLikeChapaSecret =
    key.startsWith('CHASECK_TEST-') ||
    key.startsWith('CHASECK-') ||
    key.startsWith('CHAPA_TEST_') ||
    key.startsWith('CHAPA_LIVE_');
  res.json({
    mode: testMode ? 'CHAPA_TEST_MODE' : configured ? 'CHAPA_SANDBOX' : 'CHAPA_TEST_MODE',
    api_version: v2 ? 'v2' : 'v1',
    chapa_base_url: getChapaBaseUrl(),
    key_configured: configured,
    key_format_hint: testMode
      ? 'CHAPA_MODE=TEST is active — instant built-in Chapa Test Mode deposits'
      : looksLikeChapaSecret
        ? `Valid Chapa ${v2 ? 'v2' : 'v1'} key prefix detected`
        : configured
          ? 'Chapa key prefix unrecognized — verify CHAPA_SECRET_KEY.'
          : 'No Chapa key configured — running in built-in Chapa Test Mode',
    callback_public: isPublicHttpsUrl(process.env.CHAPA_CALLBACK_URL || getPublicOrigin(req)),
  });
};

const notifyBookSaleStakeholders = async ({ bookId, totalAmount, provider, txRef }) => {
  const adminAmount = parseFloat((totalAmount * 0.07).toFixed(2));
  const authorAmount = parseFloat((totalAmount - adminAmount).toFixed(2));

  const bookResult = await db.query('SELECT title, author_id FROM books WHERE id = $1', [bookId]);
  if (bookResult.rows.length > 0) {
    const book = bookResult.rows[0];
    if (book.copyright_status && book.copyright_status !== 'APPROVED') {
      res.status(403);
      throw new Error('This book is pending admin approval or has been blocked.');
    }
    if (book.author_id) {
      const settingsRes = await db.query(
        'SELECT cbe_account, telebirr_phone FROM author_payment_settings WHERE user_id = $1',
        [book.author_id]
      );
      const settings = settingsRes.rows[0] || {};
      let payoutInfo = '';
      if (provider?.includes('TELE')) {
        payoutInfo = settings.telebirr_phone ? ` (Telebirr: ${settings.telebirr_phone})` : '';
      } else if (provider?.includes('CBE')) {
        payoutInfo = settings.cbe_account ? ` (CBE: ${settings.cbe_account})` : '';
      } else if (settings.telebirr_phone || settings.cbe_account) {
        payoutInfo = ` (Payout ready: ${settings.telebirr_phone || settings.cbe_account})`;
      }

      await createNotification(
        book.author_id,
        `🎉 Book Sale: "${book.title}"`,
        `Your book "${book.title}" was purchased! Total: ${totalAmount.toFixed(2)} ETB (${totalAmount.toFixed(0)} GETSE Tokens). Your earnings (93%): ${authorAmount.toFixed(2)} ETB. Platform fee (7%): ${adminAmount.toFixed(2)} ETB.${payoutInfo}`,
        'success'
      );
    }
  }

  const adminResult = await db.query("SELECT id FROM users WHERE role = 'ADMIN'");
  for (const admin of adminResult.rows) {
    await createNotification(
      admin.id,
      `💰 7% Platform Fee Received`,
      `Book sale recorded (Ref: ${txRef}). Total: ${totalAmount.toFixed(2)} ETB. 7% Commission: ${adminAmount.toFixed(2)} ETB.`,
      'info'
    );
  }

  return { authorAmount, adminAmount };
};

/**
 * Shared atomic helper to verify (when needed) and credit a Chapa token deposit exactly once.
 */
const settleChapaDeposit = async ({ txRef, userId = null, verifyWithChapa = true, testApprove = false }) => {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const queryText = userId
      ? `SELECT * FROM token_transactions WHERE tx_ref = $1 AND user_id = $2 AND tx_type = 'DEPOSIT' FOR UPDATE`
      : `SELECT * FROM token_transactions WHERE tx_ref = $1 AND tx_type = 'DEPOSIT' FOR UPDATE`;
    const queryParams = userId ? [txRef, userId] : [txRef];

    const { rows: txnRows } = await client.query(queryText, queryParams);
    if (txnRows.length === 0) {
      await client.query('ROLLBACK');
      const err = new Error('Deposit transaction not found');
      err.statusCode = 404;
      throw err;
    }

    const txn = txnRows[0];
    const targetUserId = txn.user_id;

    if (txn.status === 'COMPLETED') {
      const { rows: uRows } = await client.query(
        'SELECT COALESCE(token_balance, 0) AS token_balance FROM users WHERE id = $1',
        [targetUserId]
      );
      await client.query('COMMIT');
      return {
        alreadyCompleted: true,
        depositedTokens: parseFloat(txn.tokens),
        tokenBalance: parseFloat(uRows[0]?.token_balance || 0),
        transaction: txn,
      };
    }

    if (txn.gateway === 'CHAPA_SANDBOX') {
      if (!hasLiveChapaKey()) {
        await client.query('ROLLBACK');
        const err = new Error('Chapa API key is not active; cannot verify sandbox transaction.');
        err.statusCode = 500;
        throw err;
      }
      const verifyResult = await verifyChapaPayment(txRef, parseFloat(txn.amount));
      if (!verifyResult.verified) {
        await client.query('ROLLBACK');
        const err = new Error(
          `Chapa payment status is ${verifyResult.status}. Complete checkout on Chapa before verifying.`
        );
        err.statusCode = 400;
        throw err;
      }
    } else if (hasLiveChapaKey() && !isExplicitTestMode()) {
      await client.query('ROLLBACK');
      const err = new Error('Local test deposits cannot be approved while Chapa Sandbox/Live mode is active.');
      err.statusCode = 403;
      throw err;
    }

    const creditedTokens = parseFloat(txn.tokens);

    const { rows: updatedUsers } = await client.query(
      `UPDATE users SET token_balance = COALESCE(token_balance, 0) + $1 WHERE id = $2 RETURNING token_balance`,
      [creditedTokens, targetUserId]
    );

    const { rows: updatedTxn } = await client.query(
      `UPDATE token_transactions SET status = 'COMPLETED' WHERE id = $1 RETURNING *`,
      [txn.id]
    );

    await client.query('COMMIT');

    const newBalance = parseFloat(updatedUsers[0]?.token_balance || 0);

    await createNotification(
      targetUserId,
      `🪙 +${creditedTokens.toFixed(0)} GETSE Tokens Deposited`,
      `Deposited ${creditedTokens.toFixed(2)} ETB via Chapa (${txn.provider}). New balance: ${newBalance.toFixed(2)} GETSE Tokens.`,
      'success'
    );

    await logAudit({
      section: 'PAYMENTS',
      action: 'CHAPA_DEPOSIT_COMPLETED',
      actor: { id: targetUserId, username: `User #${targetUserId}`, role: 'READER' },
      targetType: 'transaction',
      targetId: txRef,
      summary: `Credited +${creditedTokens.toFixed(2)} GETSE Tokens via ${txn.provider} (${txn.gateway})`,
      metadata: { tx_ref: txRef, amount_etb: creditedTokens, provider: txn.provider, gateway: txn.gateway, new_balance: newBalance },
    });

    return {
      alreadyCompleted: false,
      depositedTokens: creditedTokens,
      tokenBalance: newBalance,
      transaction: updatedTxn[0],
    };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw err;
  } finally {
    client.release();
  }
};

// @desc    Get reader's GETSE Token Wallet balance & transaction history (1 Birr = 1 Token)
// @route   GET /api/payments/wallet
// @access  Private
const getWallet = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { rows: userRows } = await db.query(
      'SELECT COALESCE(token_balance, 0) AS token_balance FROM users WHERE id = $1',
      [userId]
    );
    const { rows: txns } = await db.query(
      `SELECT tt.*, b.title AS book_title
       FROM token_transactions tt
       LEFT JOIN books b ON tt.book_id = b.id
       WHERE tt.user_id = $1
       ORDER BY tt.created_at DESC
       LIMIT 40`,
      [userId]
    );

    res.json({
      token_balance: parseFloat(userRows[0]?.token_balance || 0),
      rate: '1 ETB = 1 GETSE Token',
      gateway_mode: hasLiveChapaKey() ? 'CHAPA_SANDBOX' : 'CHAPA_TEST_MODE',
      transactions: txns,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Initiate Birr deposit as GETSE Tokens via Chapa Pay (Telebirr / CBE Birr) — 1 ETB = 1 Token
// @route   POST /api/payments/deposit/initiate
// @access  Private
const initiateTokenDeposit = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const rawAmount = parseFloat(req.body.amount);
    const provider = (req.body.provider || 'TELEBIRR').toString().trim().toUpperCase();
    const identifier = (req.body.identifier || '').toString().trim();

    if (isNaN(rawAmount) || rawAmount < 1 || rawAmount > 100000) {
      res.status(400);
      throw new Error('Deposit amount must be between 1 and 100,000 ETB.');
    }

    const amount = parseFloat(rawAmount.toFixed(2));
    const tokens = amount; // 1 Birr = 1 GETSE Token
    const txRef = `GETSE-CHAPA-${userId}-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const origin = getPublicOrigin(req);

    let gatewayMode = 'CHAPA_TEST';
    let checkoutUrl = `${origin}/api/payments/chapa/test-checkout?tx_ref=${encodeURIComponent(txRef)}`;
    let chapaNotice = null;

    if (hasLiveChapaKey()) {
      try {
        const publicCallback = process.env.CHAPA_CALLBACK_URL && isPublicHttpsUrl(process.env.CHAPA_CALLBACK_URL)
          ? process.env.CHAPA_CALLBACK_URL.trim()
          : (isPublicHttpsUrl(origin) ? `${origin}/api/payments/chapa/callback?tx_ref=${encodeURIComponent(txRef)}` : null);
        const publicReturn = process.env.CHAPA_RETURN_URL && isPublicHttpsUrl(process.env.CHAPA_RETURN_URL)
          ? process.env.CHAPA_RETURN_URL.trim()
          : (isPublicHttpsUrl(origin) ? `${origin}/api/payments/chapa/return?tx_ref=${encodeURIComponent(txRef)}` : null);

        const initRes = await initializeChapaPayment({
          amount,
          email: req.user.email && req.user.email.includes('@') ? req.user.email.trim() : `reader${userId}@getse.et`,
          firstName: sanitizeNamePart(req.user.username, 'GETSE'),
          lastName: 'Reader',
          phoneNumber: identifier,
          txRef,
          callbackUrl: publicCallback,
          returnUrl: publicReturn,
          title: 'GETSE Tokens',
          description: `Deposit ${amount} ETB via ${provider}`,
        });

        if (!initRes.checkoutUrl) {
          const err = new Error(initRes.raw?.message || 'Chapa API did not return a checkout URL.');
          err.statusCode = 502;
          throw err;
        }

        checkoutUrl = initRes.checkoutUrl;
        gatewayMode = 'CHAPA_SANDBOX';
      } catch (chapaErr) {
        const apiMsg = typeof chapaErr.response?.data?.message === 'string'
          ? chapaErr.response.data.message
          : JSON.stringify(chapaErr.response?.data?.message || chapaErr.message);
        res.status(chapaErr.statusCode || 502);
        throw new Error(`Chapa initialization failed (${chapaErr.response?.status || 'error'}): ${apiMsg}`);
      }
    } else {
      chapaNotice = isExplicitTestMode()
        ? null
        : 'Running in built-in Chapa Test Mode.';
    }

    const metaNote = `${provider}${identifier ? ` (${identifier})` : ''} via Chapa ${gatewayMode === 'CHAPA_SANDBOX' ? 'Sandbox' : 'Test Mode'}`;

    const { rows } = await db.query(
      `INSERT INTO token_transactions (user_id, tx_type, amount, tokens, provider, gateway, tx_ref, chapa_checkout_url, status, meta_note)
       VALUES ($1, 'DEPOSIT', $2, $3, $4, $5, $6, $7, 'PENDING', $8)
       RETURNING *`,
      [userId, amount, tokens, provider, gatewayMode, txRef, checkoutUrl, metaNote]
    );

    await logAudit({
      section: 'PAYMENTS',
      action: 'CHAPA_DEPOSIT_INITIATED',
      req,
      targetType: 'transaction',
      targetId: txRef,
      summary: `${req.user.username} initiated ${amount.toFixed(2)} ETB Chapa deposit via ${provider} (${gatewayMode})`,
      metadata: { tx_ref: txRef, amount, provider, gateway: gatewayMode },
    });

    res.status(201).json({
      message: 'Chapa deposit initialized (1 Birr = 1 GETSE Token)',
      mode: gatewayMode,
      chapa_notice: chapaNotice,
      checkout_url: checkoutUrl,
      tx_ref: txRef,
      amount,
      tokens,
      provider,
      rate: '1 ETB = 1 GETSE Token',
      transaction: rows[0],
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Verify Chapa deposit & credit GETSE Tokens to wallet (1 ETB = 1 Token)
// @route   POST /api/payments/deposit/verify
// @access  Private
const verifyTokenDeposit = async (req, res, next) => {
  try {
    const txRef = (req.body.tx_ref || '').toString().trim();
    if (!txRef) {
      res.status(400);
      throw new Error('Transaction reference (tx_ref) is required');
    }

    const testApprove = Boolean(req.body.test_approve);
    const result = await settleChapaDeposit({
      txRef,
      userId: req.user.id,
      verifyWithChapa: true,
      testApprove,
    });

    res.json({
      message: result.alreadyCompleted
        ? 'Deposit already verified and credited!'
        : `${result.depositedTokens.toFixed(0)} GETSE Tokens added to your wallet!`,
      status: 'COMPLETED',
      deposited_tokens: result.depositedTokens,
      token_balance: result.tokenBalance,
      transaction: result.transaction,
    });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Public Chapa callback URL (GET/POST /api/payments/chapa/callback?tx_ref=...)
// @access  Public (called by Chapa servers)
const chapaCallback = async (req, res, next) => {
  try {
    const txRef = (
      req.query.trx_ref ||
      req.query.tx_ref ||
      req.query.merchant_reference ||
      req.body?.merchant_reference ||
      req.body?.tx_ref ||
      req.body?.trx_ref ||
      ''
    ).toString().trim();
    if (!txRef) {
      return res.status(400).json({ status: 'error', message: 'Missing tx_ref' });
    }
    const result = await settleChapaDeposit({ txRef, verifyWithChapa: true, testApprove: false });
    res.json({
      status: 'success',
      tx_ref: txRef,
      deposited_tokens: result.depositedTokens,
      token_balance: result.tokenBalance,
    });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Public Chapa webhook listener (POST /api/payments/chapa/webhook)
// @access  Public (HMAC validated when CHAPA_WEBHOOK_SECRET is configured)
const chapaWebhook = async (req, res, next) => {
  try {
    const signature = req.headers['x-chapa-signature'] || req.headers['chapa-signature'] || '';
    const sigCheck = verifyWebhookSignature(req.rawBody || req.body, signature);
    if (!sigCheck.valid) {
      return res.status(401).json({ message: 'Invalid Chapa webhook signature' });
    }

    const txRef = (
      req.body?.merchant_reference ||
      req.body?.tx_ref ||
      req.body?.trx_ref ||
      req.body?.data?.merchant_reference ||
      req.body?.data?.tx_ref ||
      ''
    ).toString().trim();
    if (!txRef) {
      return res.status(400).json({ message: 'Missing tx_ref / merchant_reference in webhook payload' });
    }

    const result = await settleChapaDeposit({ txRef, verifyWithChapa: true, testApprove: false });
    await logAudit({
      section: 'PAYMENTS',
      action: 'CHAPA_WEBHOOK_PROCESSED',
      req,
      targetType: 'transaction',
      targetId: txRef,
      summary: `Chapa webhook verified & settled ${txRef}`,
      metadata: { tx_ref: txRef, token_balance: result.tokenBalance },
    });
    res.json({ received: true, status: 'COMPLETED', token_balance: result.tokenBalance });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Branded HTML return page after Chapa hosted checkout
// @route   GET /api/payments/chapa/return
// @access  Public
const chapaReturnPage = async (req, res) => {
  const txRef = (req.query.tx_ref || req.query.trx_ref || req.query.merchant_reference || '').toString().trim();
  let title = 'Payment Verification';
  let subtitle = 'Return to the GETSE app and tap Verify Deposit.';
  let success = false;

  if (txRef) {
    try {
      const result = await settleChapaDeposit({ txRef, verifyWithChapa: true, testApprove: false });
      success = true;
      title = `+${result.depositedTokens.toFixed(0)} GETSE Tokens Credited!`;
      subtitle = `Your new wallet balance is ${result.tokenBalance.toFixed(2)} GETSE Tokens. You can now close this page and return to GETSE.`;
    } catch (e) {
      subtitle = e.message || subtitle;
    }
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GETSE Chapa Checkout</title>
<style>body{font-family:system-ui,sans-serif;background:#F8FAF8;margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px}.card{background:#fff;border-radius:16px;padding:32px;max-width:420px;width:100%;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.08);border-top:6px solid #006400}h1{color:#006400;margin:12px 0 8px;font-size:22px}p{color:#4b5563;line-height:1.5;font-size:14px}.badge{display:inline-block;background:#e8f5e9;color:#006400;padding:4px 12px;border-radius:999px;font-weight:700;font-size:12px}</style>
</head>
<body><div class="card"><div style="font-size:48px">${success ? '✅' : '⏳'}</div><span class="badge">Chapa Pay • GETSE Tokens</span><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p><p style="font-size:12px;color:#9ca3af;margin-top:16px">Ref: ${escapeHtml(txRef || 'N/A')}</p></div></body>
</html>`);
};

// @desc    Built-in Chapa Test Checkout Gateway UI (only when CHAPA_MODE=TEST / unconfigured)
// @route   GET /api/payments/chapa/test-checkout
// @access  Public
const chapaTestCheckoutPage = async (req, res) => {
  const txRef = (req.query.tx_ref || '').toString().trim();
  const { rows } = await db.query('SELECT * FROM token_transactions WHERE tx_ref = $1', [txRef]);
  const txn = rows[0];
  if (!txn) {
    return res.status(404).send('<h3>Deposit transaction not found</h3>');
  }
  if (txn.gateway !== 'CHAPA_TEST' || (hasLiveChapaKey() && !isExplicitTestMode())) {
    return res.status(403).send('<h3>Test checkout is disabled for Chapa Sandbox/Live transactions.</h3>');
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chapa Pay Test Mode — GETSE</title>
<style>body{font-family:system-ui,sans-serif;background:#F3F7F4;margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:16px}.card{background:#fff;border-radius:16px;padding:28px;max-width:420px;width:100%;box-shadow:0 12px 32px rgba(0,0,0,.08);border-top:6px solid #006400}.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f1f5f9;font-size:14px}.btn{width:100%;margin-top:20px;padding:14px;border:none;border-radius:10px;background:#006400;color:#fff;font-size:15px;font-weight:700;cursor:pointer}.btn:hover{background:#15803d}</style>
</head>
<body><div class="card">
<div style="font-weight:800;color:#006400;font-size:18px;margin-bottom:4px">Chapa Pay • Test Checkout</div>
<div style="color:#6b7280;font-size:12px;margin-bottom:16px">1 ETB = 1 GETSE Token • Secure Sandbox Simulation</div>
<div class="row"><span>Provider</span><strong>${escapeHtml(txn.provider || 'TELEBIRR')}</strong></div>
<div class="row"><span>Amount</span><strong>${parseFloat(txn.amount).toFixed(2)} ETB</strong></div>
<div class="row"><span>Tokens Credited</span><strong style="color:#006400">+${parseFloat(txn.tokens).toFixed(0)} GETSE Tokens</strong></div>
<div class="row" style="border:none"><span>Ref</span><code>${escapeHtml(txn.tx_ref)}</code></div>
<form method="GET" action="/api/payments/chapa/test-complete">
  <input type="hidden" name="tx_ref" value="${escapeHtml(txn.tx_ref)}" />
  <button class="btn" type="submit">Pay ${parseFloat(txn.amount).toFixed(0)} ETB (Approve Test Mode)</button>
</form>
</div></body></html>`);
};

// @desc    Complete built-in Chapa Test Checkout & redirect to return receipt
// @route   GET /api/payments/chapa/test-complete
// @access  Public
const chapaTestComplete = async (req, res, next) => {
  try {
    const txRef = (req.query.tx_ref || '').toString().trim();
    await settleChapaDeposit({ txRef, verifyWithChapa: true, testApprove: true });
    res.redirect(`/api/payments/chapa/return?tx_ref=${encodeURIComponent(txRef)}`);
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Purchase a book directly using GETSE Token wallet (1 Birr = 1 Token)
// @route   POST /api/payments/purchase-with-tokens
// @access  Private (Reader)
const purchaseBookWithTokens = async (req, res, next) => {
  const client = await db.getClient();
  try {
    const userId = req.user.id;
    const bookId = parseInt(req.body.book_id, 10);

    if (!bookId) {
      res.status(400);
      throw new Error('Valid book_id is required');
    }

    await client.query('BEGIN');

    const { rows: bookRows } = await client.query('SELECT * FROM books WHERE id = $1', [bookId]);
    if (bookRows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404);
      throw new Error('Book not found');
    }
    const book = bookRows[0];
    if (book.copyright_status && book.copyright_status !== 'APPROVED') {
      await client.query('ROLLBACK');
      res.status(403);
      throw new Error('This book is pending admin approval or has been blocked.');
    }

    const { rows: existingPurchase } = await client.query(
      'SELECT * FROM purchases WHERE user_id = $1 AND book_id = $2',
      [userId, bookId]
    );
    if (existingPurchase.length > 0) {
      await client.query('ROLLBACK');
      res.status(400);
      throw new Error('You have already purchased this book');
    }

    const isFreeBook = Boolean(book.is_free) || parseFloat(book.price || 0) <= 0;
    const priceTokens = isFreeBook ? 0.0 : parseFloat(parseFloat(book.price || 0).toFixed(2));

    const { rows: userRows } = await client.query(
      'SELECT COALESCE(token_balance, 0) AS token_balance FROM users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    const currentBalance = parseFloat(userRows[0]?.token_balance || 0);

    if (currentBalance < priceTokens) {
      await client.query('ROLLBACK');
      return res.status(402).json({
        code: 'INSUFFICIENT_TOKENS',
        message: `Insufficient GETSE Tokens. Needed: ${priceTokens.toFixed(0)} Tokens, available: ${currentBalance.toFixed(0)} Tokens.`,
        required_tokens: priceTokens,
        token_balance: currentBalance,
        shortfall: parseFloat((priceTokens - currentBalance).toFixed(2)),
      });
    }

    const { rows: updatedUsers } = await client.query(
      'UPDATE users SET token_balance = COALESCE(token_balance, 0) - $1 WHERE id = $2 RETURNING token_balance',
      [priceTokens, userId]
    );
    const newBalance = parseFloat(updatedUsers[0]?.token_balance || 0);

    const txRef = `GETSE-TOK-${userId}-${bookId}-${Date.now()}`;
    const adminAmount = parseFloat((priceTokens * 0.07).toFixed(2));
    const authorAmount = parseFloat((priceTokens - adminAmount).toFixed(2));

    await client.query(
      `INSERT INTO token_transactions (user_id, tx_type, amount, tokens, provider, gateway, tx_ref, status, book_id, meta_note)
       VALUES ($1, 'PURCHASE', $2, $3, 'GETSE_TOKEN', 'WALLET', $4, 'COMPLETED', $5, $6)`,
      [userId, priceTokens, priceTokens, txRef, bookId, `Purchased "${book.title}"`]
    );

    await client.query(
      `INSERT INTO payments (user_id, book_id, amount, provider, transaction_ref, status, author_amount, admin_amount)
       VALUES ($1, $2, $3, 'GETSE_TOKEN', $4, 'COMPLETED', $5, $6)`,
      [userId, bookId, priceTokens, txRef, authorAmount, adminAmount]
    );

    const { rows: purchaseRows } = await client.query(
      `INSERT INTO purchases (user_id, book_id)
       VALUES ($1, $2)
       ON CONFLICT (user_id, book_id) DO NOTHING
       RETURNING *`,
      [userId, bookId]
    );

    await client.query('COMMIT');

    await notifyBookSaleStakeholders({
      bookId,
      totalAmount: priceTokens,
      provider: 'GETSE_TOKEN',
      txRef,
    });

    await createNotification(
      userId,
      `📚 Purchased "${book.title}"`,
      `Paid ${priceTokens.toFixed(0)} GETSE Tokens. Remaining balance: ${newBalance.toFixed(2)} Tokens.`,
      'success'
    );

    await logAudit({
      section: 'PAYMENTS',
      action: 'BOOK_PURCHASED_TOKENS',
      req,
      targetType: 'book',
      targetId: bookId,
      summary: `${req.user.username} purchased "${book.title}" for ${priceTokens.toFixed(2)} GETSE Tokens (Author: ${authorAmount} ETB, Fee: ${adminAmount} ETB)`,
      metadata: { tx_ref: txRef, book_id: bookId, book_title: book.title, amount: priceTokens, author_amount: authorAmount, admin_amount: adminAmount },
    });

    res.status(201).json({
      message: 'Book purchased successfully with GETSE Tokens!',
      payment_status: 'COMPLETED',
      transaction_ref: txRef,
      tokens_paid: priceTokens,
      token_balance: newBalance,
      author_amount: authorAmount,
      admin_amount: adminAmount,
      purchase: purchaseRows[0] || { user_id: userId, book_id: bookId },
    });
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    next(error);
  } finally {
    client.release();
  }
};

// @desc    Initiate a simulated payment (Legacy Telebirr / CBE Birr endpoint kept compatible)
// @route   POST /api/payments/initiate
// @access  Private (Reader)
const initiatePayment = async (req, res, next) => {
  try {
    const { book_id, provider, identifier } = req.body;
    const user_id = req.user.id;

    if (!book_id || !provider) {
      res.status(400);
      throw new Error('Please provide book_id and provider');
    }

    const accountIdentifier = identifier || (provider.toUpperCase().includes('TELE') ? '0960595758' : '1000528841817');

    const bookResult = await db.query('SELECT * FROM books WHERE id = $1', [book_id]);
    if (bookResult.rows.length === 0) {
      res.status(404);
      throw new Error('Book not found');
    }
    const book = bookResult.rows[0];
    if (book.copyright_status && book.copyright_status !== 'APPROVED') {
      res.status(403);
      throw new Error('This book is pending admin approval or has been blocked.');
    }

    const existing = await db.query(
      'SELECT * FROM purchases WHERE user_id = $1 AND book_id = $2',
      [user_id, book_id]
    );
    if (existing.rows.length > 0) {
      res.status(400);
      throw new Error('You have already purchased this book');
    }

    const txnRef = `TXN-${provider.toUpperCase().substring(0, 3)}-${Math.floor(100000 + Math.random() * 900000)}`;

    const { rows } = await db.query(
      `INSERT INTO payments (user_id, book_id, amount, provider, transaction_ref, status)
       VALUES ($1, $2, $3, $4, $5, 'PENDING')
       RETURNING *`,
      [user_id, book_id, book.price, provider.toUpperCase(), txnRef]
    );

    res.status(201).json({
      message: 'Payment initiated',
      accountIdentifier,
      transaction: rows[0],
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Confirm and finalize a simulated payment (Legacy endpoint kept compatible)
// @route   POST /api/payments/confirm
// @access  Private (Reader)
const confirmPayment = async (req, res, next) => {
  try {
    const { transaction_ref } = req.body;
    const user_id = req.user.id;

    if (!transaction_ref) {
      res.status(400);
      throw new Error('Transaction reference is required');
    }

    const paymentResult = await db.query(
      'SELECT * FROM payments WHERE transaction_ref = $1 AND user_id = $2',
      [transaction_ref, user_id]
    );

    if (paymentResult.rows.length === 0) {
      res.status(404);
      throw new Error('Transaction not found');
    }

    const payment = paymentResult.rows[0];

    if (payment.status !== 'PENDING') {
      res.status(400);
      throw new Error(`Transaction is already in ${payment.status} status`);
    }

    const totalAmount = parseFloat(payment.amount || 0);
    const adminAmount = parseFloat((totalAmount * 0.07).toFixed(2));
    const authorAmount = parseFloat((totalAmount - adminAmount).toFixed(2));

    await db.query(
      "UPDATE payments SET status = 'COMPLETED', author_amount = $2, admin_amount = $3 WHERE id = $1",
      [payment.id, authorAmount, adminAmount]
    );

    const purchaseResult = await db.query(
      `INSERT INTO purchases (user_id, book_id)
       VALUES ($1, $2)
       ON CONFLICT (user_id, book_id) DO NOTHING
       RETURNING *`,
      [user_id, payment.book_id]
    );

    await notifyBookSaleStakeholders({
      bookId: payment.book_id,
      totalAmount,
      provider: payment.provider,
      txRef: payment.transaction_ref,
    });

    res.json({
      message: 'Payment confirmed and purchase recorded successfully!',
      payment_status: 'COMPLETED',
      author_amount: authorAmount,
      admin_amount: adminAmount,
      purchase: purchaseResult.rows[0] || { user_id, book_id: payment.book_id },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
