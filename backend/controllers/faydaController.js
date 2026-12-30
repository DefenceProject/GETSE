const crypto = require('crypto');
const db = require('../config/db');
const { createNotification } = require('./notificationController');
const { logAudit } = require('../services/auditService');
const {
  getFaydaConfig,
  createPkcePair,
  buildAuthorizeUrl,
  exchangeOidcCodeForProfile,
  maskFaydaNumber,
} = require('../services/faydaService');

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const getRequestOrigin = (req) => {
  if (process.env.PUBLIC_API_URL) {
    return process.env.PUBLIC_API_URL.replace(/\/$/, '');
  }
  return `${req.protocol}://${req.get('host')}`;
};

const isSafeReturnUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url) || /^https:\/\/[a-z0-9.-]+/i.test(url);
};

// @desc    Get Fayda OIDC configuration status + current user verification details
// @route   GET /api/fayda/status
// @access  Private
const getFaydaStatus = async (req, res, next) => {
  try {
    await db.ready;
    const config = getFaydaConfig(getRequestOrigin(req));
    const { rows } = await db.query(
      `SELECT id, username, role, fayda_verified, fayda_fan_masked, fayda_verified_name, fayda_verified_phone, fayda_verified_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    const u = rows[0] || {};
    res.json({
      mode: config.mode,
      has_live_credentials: config.hasLiveCredentials,
      redirect_uri: config.redirectUri,
      public_jwk_kid: config.publicJwk?.kid || null,
      fayda_verified: Boolean(u.fayda_verified),
      fayda_fan_masked: u.fayda_fan_masked || null,
      fayda_verified_name: u.fayda_verified_name || null,
      fayda_verified_phone: u.fayda_verified_phone || null,
      fayda_verified_at: u.fayda_verified_at || null,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Initiate Fayda eSignet OIDC author identity verification session
// @route   POST /api/fayda/initiate
// @access  Private (AUTHOR, ADMIN)
const initiateFaydaVerification = async (req, res, next) => {
  try {
    await db.ready;
    const origin = getRequestOrigin(req);
    const config = getFaydaConfig(origin);
    const returnTo = isSafeReturnUrl(req.body?.return_to) ? req.body.return_to : null;

    const state = crypto.randomBytes(24).toString('hex');
    const nonce = crypto.randomBytes(16).toString('hex');
    const { codeVerifier, codeChallenge } = createPkcePair();

    await db.query(
      `INSERT INTO fayda_auth_sessions (state, user_id, code_verifier, nonce, return_to, mode, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW() + INTERVAL '15 minutes')`,
      [state, req.user.id, codeVerifier, nonce, returnTo, config.mode]
    );

    const authorizeUrl = buildAuthorizeUrl(config, { state, nonce, codeChallenge, origin });

    await logAudit({
      section: 'AUTHOR',
      action: 'FAYDA_VERIFICATION_INITIATED',
      req,
      targetType: 'user',
      targetId: req.user.id,
      summary: `${req.user.username} initiated Fayda identity verification (${config.mode})`,
      metadata: { mode: config.mode },
    });

    res.json({
      authorize_url: authorizeUrl,
      state,
      mode: config.mode,
      expires_in_seconds: 900,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Built-in Fayda eSignet Hosted Auth & OTP Simulator Page (when FAYDA_MODE=TEST)
// @route   GET /api/fayda/test-authorize
// @access  Public (state-bound)
const renderFaydaTestAuthorize = async (req, res, next) => {
  try {
    await db.ready;
    const state = String(req.query.state || '').trim();
    const { rows } = await db.query(
      `SELECT s.*, u.username, u.email
       FROM fayda_auth_sessions s
       JOIN users u ON s.user_id = u.id
       WHERE s.state = $1 AND s.expires_at > NOW()`,
      [state]
    );

    if (rows.length === 0) {
      return res.status(404).send('<h3>Fayda verification session expired or not found. Please start again from GETSE.</h3>');
    }

    const session = rows[0];
    const generatedOtp = session.test_otp || String(crypto.randomInt(100000, 1000000));
    if (!session.test_otp) {
      await db.query('UPDATE fayda_auth_sessions SET test_otp = $1 WHERE state = $2', [generatedOtp, state]);
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Fayda eSignet (Test Mode) — Author Identity Verification</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f1f5f9; margin: 0; padding: 24px; color: #0f172a; }
    .card { max-width: 460px; margin: 28px auto; background: #fff; border-radius: 16px; box-shadow: 0 12px 32px rgba(15,23,42,0.1); overflow: hidden; border: 1px solid #e2e8f0; }
    .hdr { background: linear-gradient(135deg, #0b4f6c, #0f766e); color: #fff; padding: 20px 24px; }
    .hdr h1 { margin: 0; font-size: 1.2rem; }
    .hdr p { margin: 6px 0 0; font-size: 0.84rem; opacity: 0.9; }
    .body { padding: 22px 24px; }
    .badge { display: inline-block; background: #fef3c7; color: #92400e; font-weight: 700; font-size: 0.75rem; padding: 4px 10px; border-radius: 999px; margin-bottom: 12px; }
    label { display: block; font-size: 0.82rem; font-weight: 700; margin-bottom: 5px; color: #334155; }
    input { width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1.5px solid #cbd5e1; border-radius: 8px; font-size: 0.94rem; margin-bottom: 14px; }
    .otp-box { background: #ecfdf5; border: 1px dashed #10b981; border-radius: 8px; padding: 10px 12px; font-size: 0.82rem; color: #065f46; margin-bottom: 14px; }
    .btn { width: 100%; padding: 12px; border: none; border-radius: 10px; font-weight: 700; font-size: 0.95rem; cursor: pointer; background: #0b4f6c; color: #fff; }
    .cancel { display: block; text-align: center; margin-top: 12px; font-size: 0.84rem; color: #64748b; text-decoration: none; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <h1>🇪🇹 Fayda Digital ID (eSignet)</h1>
      <p>Verifying Relying Party: <strong>GETSE Platform</strong> for @${escapeHtml(session.username)}</p>
    </div>
    <div class="body">
      <div class="badge">SANDBOX TEST SIMULATOR (FAYDA_MODE=TEST)</div>
      <form method="POST" action="/api/fayda/test-authorize/complete">
        <input type="hidden" name="state" value="${escapeHtml(state)}" />
        <label>Fayda Number (12-digit FAN / FIN)</label>
        <input name="fan" pattern="[0-9\\s-]{12,19}" placeholder="e.g. 1234 5678 9012" required />

        <label>Legal Full Name (as on Fayda ID)</label>
        <input name="full_name" value="${escapeHtml(session.username)}" placeholder="e.g. Abebe Kebede Tadesse" required />

        <label>Registered Ethiopian Phone Number</label>
        <input name="phone" placeholder="e.g. 0911223344" required />

        <div class="otp-box">
          Test Mode SMS OTP Preview: <strong>${escapeHtml(generatedOtp)}</strong> (enter this code below to consent &amp; share your verified name/phone with GETSE)
        </div>

        <label>6-Digit Fayda SMS OTP</label>
        <input name="otp" pattern="\\d{6}" placeholder="Enter 6-digit OTP" required />

        <button class="btn" type="submit">Consent &amp; Verify with Fayda</button>
      </form>
      <a class="cancel" href="/api/fayda/callback?error=access_denied&state=${encodeURIComponent(state)}">Cancel Verification</a>
    </div>
  </div>
</body>
</html>`);
  } catch (err) {
    next(err);
  }
};

// @desc    Complete Fayda Test Mode consent & redirect with authorization code
// @route   POST /api/fayda/test-authorize/complete
// @access  Public (state + OTP validated)
const completeFaydaTestAuthorize = async (req, res, next) => {
  try {
    await db.ready;
    const state = String(req.body.state || '').trim();
    const fanDigits = String(req.body.fan || '').replace(/\D/g, '');
    const fullName = String(req.body.full_name || '').trim();
    const phone = String(req.body.phone || '').trim();
    const otp = String(req.body.otp || '').trim();

    const { rows } = await db.query(
      'SELECT * FROM fayda_auth_sessions WHERE state = $1 AND mode = $2 AND expires_at > NOW()',
      [state, 'TEST']
    );
    if (rows.length === 0) {
      return res.status(404).send('<h3>Session expired. Please restart Fayda verification from GETSE.</h3>');
    }
    const session = rows[0];

    if (fanDigits.length !== 12) {
      return res.status(400).send('<h3>Invalid Fayda Number: please enter a 12-digit FAN/FIN. <a href="javascript:history.back()">Go back</a></h3>');
    }
    if (!fullName || fullName.length < 3) {
      return res.status(400).send('<h3>Please enter your legal full name as shown on your Fayda ID. <a href="javascript:history.back()">Go back</a></h3>');
    }
    if (otp !== session.test_otp) {
      return res.status(400).send('<h3>Incorrect OTP code. <a href="javascript:history.back()">Go back</a></h3>');
    }

    const code = crypto.randomBytes(20).toString('hex');
    await db.query(
      `UPDATE fayda_auth_sessions
       SET test_code = $1, test_fan = $2, test_full_name = $3, test_phone = $4, status = 'CODE_ISSUED'
       WHERE state = $5`,
      [code, fanDigits, fullName, phone, state]
    );

    return res.redirect(`/api/fayda/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`);
  } catch (err) {
    next(err);
  }
};

// @desc    OIDC Callback from Fayda eSignet (or Test Simulator)
// @route   GET /api/fayda/callback
// @access  Public (OIDC state validated)
const handleFaydaCallback = async (req, res, next) => {
  try {
    await db.ready;
    const state = String(req.query.state || '').trim();
    const code = String(req.query.code || '').trim();
    const oauthError = String(req.query.error || '').trim();

    const { rows: sessRows } = await db.query(
      'SELECT * FROM fayda_auth_sessions WHERE state = $1',
      [state]
    );
    if (sessRows.length === 0) {
      return res.status(400).send('<h3>Invalid or expired Fayda verification state.</h3>');
    }
    const session = sessRows[0];

    const redirectWithStatus = (statusParam, msg) => {
      if (session.return_to && isSafeReturnUrl(session.return_to)) {
        const sep = session.return_to.includes('?') ? '&' : '?';
        return res.redirect(`${session.return_to}${sep}fayda=${encodeURIComponent(statusParam)}&fayda_msg=${encodeURIComponent(msg)}`);
      }
      const isOk = statusParam === 'verified';
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(`<!DOCTYPE html>
<html><body style="font-family:system-ui,sans-serif;background:#f8fafc;padding:40px;text-align:center;">
  <div style="max-width:440px;margin:0 auto;background:#fff;padding:28px;border-radius:14px;border:1px solid #e2e8f0;">
    <div style="font-size:2.5rem;">${isOk ? '✅' : '⚠️'}</div>
    <h2 style="color:${isOk ? '#15803d' : '#b91c1c'};margin:10px 0;">${isOk ? 'Fayda Identity Verified!' : 'Fayda Verification Incomplete'}</h2>
    <p style="color:#475569;font-size:0.95rem;">${escapeHtml(msg)}</p>
    <p style="color:#64748b;font-size:0.84rem;">You may close this tab and return to the GETSE app.</p>
  </div>
</body></html>`);
    };

    if (oauthError) {
      await db.query("UPDATE fayda_auth_sessions SET status = 'CANCELLED' WHERE state = $1", [state]);
      return redirectWithStatus('cancelled', `Fayda verification cancelled (${oauthError}).`);
    }

    if (!code || session.status === 'COMPLETED') {
      return redirectWithStatus('error', 'Missing or already used Fayda authorization code.');
    }

    let profile;
    if (session.mode === 'TEST') {
      if (code !== session.test_code) {
        return redirectWithStatus('error', 'Invalid Fayda test authorization code.');
      }
      const hashedSub = crypto
        .createHash('sha256')
        .update(`FAYDA_TEST:${session.test_fan}`)
        .digest('hex');
      profile = {
        sub: `fayda_test_${hashedSub.slice(0, 28)}`,
        name: session.test_full_name,
        phone: session.test_phone,
        fanMasked: maskFaydaNumber(session.test_fan),
      };
    } else {
      const config = getFaydaConfig(getRequestOrigin(req));
      profile = await exchangeOidcCodeForProfile(config, {
        code,
        codeVerifier: session.code_verifier,
      });
    }

    if (!profile.sub || !profile.name) {
      return redirectWithStatus('error', 'Fayda did not return required identity claims.');
    }

    // Prevent another GETSE author from linking the same Fayda identity
    const { rows: dupUsers } = await db.query(
      'SELECT id, username FROM users WHERE fayda_sub = $1 AND id <> $2 LIMIT 1',
      [profile.sub, session.user_id]
    );
    if (dupUsers.length > 0) {
      await db.query("UPDATE fayda_auth_sessions SET status = 'CONFLICT' WHERE state = $1", [state]);
      return redirectWithStatus('error', 'This Fayda National ID is already linked to another GETSE account.');
    }

    await db.query(
      `UPDATE users
       SET fayda_verified = TRUE,
           fayda_sub = $1,
           fayda_fan_masked = $2,
           fayda_verified_name = $3,
           fayda_verified_phone = $4,
           fayda_verified_at = NOW()
       WHERE id = $5`,
      [profile.sub, profile.fanMasked, profile.name, profile.phone || null, session.user_id]
    );

    await db.query("UPDATE fayda_auth_sessions SET status = 'COMPLETED' WHERE state = $1", [state]);

    await createNotification(
      session.user_id,
      '🪪 Fayda National ID Verified',
      `Your author identity is now verified via Fayda (${profile.name}, ${profile.fanMasked}). Your books will display the Fayda Verified Author trust badge.`,
      'success'
    );

    await logAudit({
      section: 'AUTHOR',
      action: 'FAYDA_VERIFIED',
      req,
      targetType: 'user',
      targetId: session.user_id,
      summary: `Fayda identity verified for User #${session.user_id} (${profile.name})`,
      metadata: { mode: session.mode, fan_masked: profile.fanMasked },
    });

    return redirectWithStatus('verified', `Verified as ${profile.name} (${profile.fanMasked}).`);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getFaydaStatus,
  initiateFaydaVerification,
  renderFaydaTestAuthorize,
  completeFaydaTestAuthorize,
  handleFaydaCallback,
};
