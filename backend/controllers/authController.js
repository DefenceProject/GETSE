const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const generateToken = require('../utils/generateToken');
const { sendOtpEmail } = require('../utils/mailer');
const { logAudit } = require('../services/auditService');
const {
  getLockoutRemainingSeconds,
  recordFailedLogin,
  clearFailedLogins,
} = require('../middleware/rateLimiter');

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());

const validateStrongPassword = (password) => {
  const pwd = String(password || '');
  if (pwd.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(pwd) || !/[a-z]/.test(pwd) || !/[0-9]/.test(pwd)) {
    return 'Password must include uppercase, lowercase, and at least one number.';
  }
  return null;
};

// @desc    Send 6-digit email OTP before creating account
// @route   POST /api/auth/send-otp
// @access  Public
const sendRegistrationOtp = async (req, res, next) => {
  try {
    const username = String(req.body.username || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const normalizedRole = String(req.body.role || 'READER').trim().toUpperCase() === 'AUTHOR' ? 'AUTHOR' : 'READER';

    if (!username || username.length < 2) {
      res.status(400);
      throw new Error('Username must be at least 2 characters.');
    }
    if (!isValidEmail(email)) {
      res.status(400);
      throw new Error('Please enter a valid email address.');
    }
    const pwdErr = validateStrongPassword(password);
    if (pwdErr) {
      res.status(400);
      throw new Error(pwdErr);
    }

    const existing = await db.query(
      'SELECT id FROM users WHERE LOWER(email) = $1 OR LOWER(username) = LOWER($2)',
      [email, username]
    );
    if (existing.rows.length > 0) {
      res.status(400);
      throw new Error('An account with this email or username already exists.');
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));

    // Mark previous unused OTPs for this email as used
    await db.query("UPDATE email_otps SET used = TRUE WHERE LOWER(email) = $1 AND purpose = 'REGISTER' AND used = FALSE", [email]);

    await db.query(
      `INSERT INTO email_otps (email, otp_code, purpose, expires_at)
       VALUES ($1, $2, 'REGISTER', NOW() + INTERVAL '10 minutes')`,
      [email, otpCode]
    );

    const mailResult = await sendOtpEmail({ to: email, username, otpCode });

    if (!mailResult.sent) {
      res.status(502);
      throw new Error(`Failed to send verification email: ${mailResult.error || 'Email service rejected the request.'}`);
    }

    const payload = {
      message: mailResult.channel === 'dev_console'
        ? 'Verification OTP generated (check backend console or use test preview code).'
        : `Verification OTP sent to ${email}! Please check your Inbox (or Spam folder).`,
      email,
      role: normalizedRole,
      expires_in_minutes: 10,
      delivery: mailResult.channel,
    };

    if (mailResult.channel === 'dev_console' && process.env.NODE_ENV !== 'production') {
      payload.dev_otp = otpCode;
    }

    await logAudit({
      section: 'AUTH',
      action: 'REGISTER_OTP_SENT',
      req,
      actor: { username, email, role: normalizedRole },
      summary: `Registration OTP sent to ${email} (${normalizedRole})`,
      metadata: { delivery: mailResult.channel, role: normalizedRole },
    });

    res.status(200).json(payload);
  } catch (error) {
    next(error);
  }
};

// @desc    Verify email OTP and create new user account
// @route   POST /api/auth/register
// @access  Public
const registerUser = async (req, res, next) => {
  try {
    const username = String(req.body.username || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const otp = String(req.body.otp || '').trim();

    if (!username || !email || !password) {
      res.status(400);
      throw new Error('Username, email, and password are required.');
    }
    if (!isValidEmail(email)) {
      res.status(400);
      throw new Error('Please enter a valid email address.');
    }
    const pwdErr = validateStrongPassword(password);
    if (pwdErr) {
      res.status(400);
      throw new Error(pwdErr);
    }
    if (!/^\d{6}$/.test(otp)) {
      res.status(400);
      throw new Error('Please enter the 6-digit email verification OTP.');
    }

    // Check existing user
    const userExists = await db.query(
      'SELECT id FROM users WHERE LOWER(email) = $1 OR LOWER(username) = LOWER($2)',
      [email, username]
    );
    if (userExists.rows.length > 0) {
      res.status(400);
      throw new Error('User already exists');
    }

    // Verify OTP
    const { rows: otpRows } = await db.query(
      `SELECT *, (expires_at < NOW()) AS is_expired FROM email_otps
       WHERE LOWER(email) = $1 AND purpose = 'REGISTER' AND used = FALSE
       ORDER BY created_at DESC LIMIT 1`,
      [email]
    );

    if (otpRows.length === 0) {
      res.status(400);
      throw new Error('No active verification OTP found. Please request a new OTP.');
    }

    const latestOtp = otpRows[0];
    if (latestOtp.is_expired) {
      res.status(400);
      throw new Error('Verification OTP has expired. Please request a new OTP.');
    }
    if (latestOtp.attempts >= 5) {
      res.status(400);
      throw new Error('Too many incorrect OTP attempts. Please request a new OTP.');
    }
    if (latestOtp.otp_code !== otp) {
      await db.query('UPDATE email_otps SET attempts = attempts + 1 WHERE id = $1', [latestOtp.id]);
      res.status(400);
      throw new Error('Invalid verification OTP. Please check your email and try again.');
    }

    await db.query('UPDATE email_otps SET used = TRUE WHERE id = $1', [latestOtp.id]);

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Normalize role safely (READER or AUTHOR only on public registration)
    const normalizedRole = String(req.body.role || 'READER').trim().toUpperCase() === 'AUTHOR' ? 'AUTHOR' : 'READER';

    // Create verified user
    const newUser = await db.query(
      `INSERT INTO users (username, email, password_hash, role, is_email_verified)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id, username, email, role, avatar_url, bio, is_profile_completed, is_email_verified, COALESCE(token_balance, 0) AS token_balance`,
      [username, email, hashedPassword, normalizedRole]
    );

    if (newUser.rows[0]) {
      const user = newUser.rows[0];
      await logAudit({
        section: 'AUTH',
        action: 'USER_REGISTERED',
        req,
        actor: user,
        targetType: 'user',
        targetId: user.id,
        summary: `New ${user.role} account registered: ${user.username} (${user.email})`,
        metadata: { role: user.role },
      });
      res.status(201).json({
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        avatar_url: user.avatar_url || '',
        bio: user.bio || '',
        is_profile_completed: Boolean(user.is_profile_completed),
        is_email_verified: Boolean(user.is_email_verified),
        token_balance: parseFloat(user.token_balance || 0),
        token: generateToken(user.id, user.role),
      });
    } else {
      res.status(400);
      throw new Error('Invalid user data');
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Authenticate a user
// @route   POST /api/auth/login
// @access  Public
const loginUser = async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    const lockSec = getLockoutRemainingSeconds(email);
    if (lockSec > 0) {
      res.status(429);
      throw new Error(`Account temporarily locked due to too many failed attempts. Try again in ${Math.ceil(lockSec / 60)} minute(s).`);
    }

    const result = await db.query('SELECT * FROM users WHERE LOWER(email) = $1', [email]);
    const user = result.rows[0];

    if (user && (await bcrypt.compare(password, user.password_hash))) {
      // Block ADMIN accounts from logging in via the standard reader/author login endpoint
      if (String(user.role || '').toUpperCase() === 'ADMIN') {
        await logAudit({
          section: 'AUTH',
          action: 'ADMIN_LOGIN_WRONG_PORTAL',
          status: 'WARNING',
          req,
          actor: user,
          targetType: 'user',
          targetId: user.id,
          summary: `Blocked admin login attempt via standard portal for ${user.email}`,
        });
        res.status(403);
        throw new Error('Administrators must sign in through the dedicated Admin Login portal (/admin/login).');
      }

      clearFailedLogins(email);
      await logAudit({
        section: 'AUTH',
        action: 'USER_LOGIN',
        req,
        actor: user,
        targetType: 'user',
        targetId: user.id,
        summary: `${user.role} logged in: ${user.username} (${user.email})`,
      });
      res.json({
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        avatar_url: user.avatar_url || '',
        bio: user.bio || '',
        is_profile_completed: Boolean(user.is_profile_completed),
        is_email_verified: user.is_email_verified !== false,
        must_reset_password: Boolean(user.must_reset_password),
        token_balance: parseFloat(user.token_balance || 0),
        token: generateToken(user.id, user.role),
      });
    } else {
      recordFailedLogin(email);
      await logAudit({
        section: 'AUTH',
        action: 'USER_LOGIN_FAILED',
        status: 'WARNING',
        req,
        actor: user || { username: email, email, role: 'PUBLIC' },
        summary: `Failed login attempt for ${email}`,
      });
      res.status(401);
      throw new Error('Invalid credentials');
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Dedicated Admin login — Step 1: verify password & send 6-digit Email OTP (2FA)
// @route   POST /api/auth/admin/login
// @access  Public (rate-limited + lockout protected)
const adminLoginStep1 = async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!isValidEmail(email) || !password) {
      res.status(400);
      throw new Error('Email and password are required.');
    }

    const lockSec = getLockoutRemainingSeconds(email);
    if (lockSec > 0) {
      res.status(429);
      throw new Error(`Admin login temporarily locked. Try again in ${Math.ceil(lockSec / 60)} minute(s).`);
    }

    const result = await db.query('SELECT * FROM users WHERE LOWER(email) = $1', [email]);
    const user = result.rows[0];
    const isAdmin = user && String(user.role || '').toUpperCase() === 'ADMIN';
    const passwordValid = isAdmin && (await bcrypt.compare(password, user.password_hash));

    if (!passwordValid) {
      recordFailedLogin(email, { maxAttempts: 5, lockoutMs: 15 * 60 * 1000 });
      await logAudit({
        section: 'AUTH',
        action: 'ADMIN_LOGIN_FAILED',
        status: 'WARNING',
        req,
        actor: user || { username: email, email, role: 'PUBLIC' },
        summary: `Failed admin portal login attempt for ${email}`,
      });
      res.status(401);
      throw new Error('Invalid administrator credentials.');
    }

    clearFailedLogins(email);
    const otpCode = String(crypto.randomInt(100000, 1000000));

    await db.query(
      "UPDATE email_otps SET used = TRUE WHERE LOWER(email) = $1 AND purpose = 'ADMIN_LOGIN' AND used = FALSE",
      [email]
    );
    await db.query(
      `INSERT INTO email_otps (email, otp_code, purpose, expires_at)
       VALUES ($1, $2, 'ADMIN_LOGIN', NOW() + INTERVAL '10 minutes')`,
      [email, otpCode]
    );

    const mailResult = await sendOtpEmail({ to: email, username: user.username, otpCode });
    if (!mailResult.sent) {
      res.status(502);
      throw new Error(`Failed to send Admin 2FA code: ${mailResult.error || 'Email service unavailable.'}`);
    }

    await logAudit({
      section: 'AUTH',
      action: 'ADMIN_OTP_SENT',
      req,
      actor: user,
      targetType: 'user',
      targetId: user.id,
      summary: `Admin 2FA OTP sent to ${email}`,
      metadata: { delivery: mailResult.channel },
    });

    const payload = {
      requires_otp: true,
      email,
      expires_in_minutes: 10,
      delivery: mailResult.channel,
      message: mailResult.channel === 'dev_console'
        ? 'Admin 2FA code generated (check backend console or use test preview code).'
        : `A 6-digit Admin 2FA verification code has been sent to ${email}.`,
    };
    if (mailResult.channel === 'dev_console' && process.env.NODE_ENV !== 'production') {
      payload.dev_otp = otpCode;
    }

    res.status(200).json(payload);
  } catch (error) {
    next(error);
  }
};

// @desc    Dedicated Admin login — Step 2: verify 6-digit Email OTP & issue ADMIN JWT
// @route   POST /api/auth/admin/verify-otp
// @access  Public (rate-limited + attempt limited)
const adminLoginVerifyOtp = async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const otp = String(req.body.otp || '').trim();

    if (!isValidEmail(email) || !/^\d{6}$/.test(otp)) {
      res.status(400);
      throw new Error('Valid email and 6-digit OTP code are required.');
    }

    const lockSec = getLockoutRemainingSeconds(email);
    if (lockSec > 0) {
      res.status(429);
      throw new Error(`Admin login temporarily locked. Try again in ${Math.ceil(lockSec / 60)} minute(s).`);
    }

    const { rows: otpRows } = await db.query(
      `SELECT *, (expires_at < NOW()) AS is_expired FROM email_otps
       WHERE LOWER(email) = $1 AND purpose = 'ADMIN_LOGIN' AND used = FALSE
       ORDER BY created_at DESC LIMIT 1`,
      [email]
    );

    if (otpRows.length === 0) {
      res.status(400);
      throw new Error('No active Admin 2FA code found. Please sign in again.');
    }

    const latestOtp = otpRows[0];
    if (latestOtp.is_expired) {
      res.status(400);
      throw new Error('Admin 2FA code has expired. Please request a new code.');
    }
    if (latestOtp.attempts >= 5) {
      res.status(400);
      throw new Error('Too many incorrect OTP attempts. Please sign in again.');
    }
    if (latestOtp.otp_code !== otp) {
      await db.query('UPDATE email_otps SET attempts = attempts + 1 WHERE id = $1', [latestOtp.id]);
      recordFailedLogin(email, { maxAttempts: 5, lockoutMs: 15 * 60 * 1000 });
      res.status(401);
      throw new Error('Invalid Admin 2FA verification code.');
    }

    const userRes = await db.query(
      "SELECT * FROM users WHERE LOWER(email) = $1 AND role = 'ADMIN'",
      [email]
    );
    const user = userRes.rows[0];
    if (!user) {
      res.status(403);
      throw new Error('Administrator account not found.');
    }

    await db.query('UPDATE email_otps SET used = TRUE WHERE id = $1', [latestOtp.id]);
    clearFailedLogins(email);

    await logAudit({
      section: 'AUTH',
      action: 'ADMIN_LOGIN_SUCCESS',
      req,
      actor: user,
      targetType: 'user',
      targetId: user.id,
      summary: `Admin signed in via 2FA portal: ${user.username} (${user.email})`,
    });

    res.json({
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      avatar_url: user.avatar_url || '',
      bio: user.bio || '',
      is_profile_completed: Boolean(user.is_profile_completed),
      is_email_verified: user.is_email_verified !== false,
      must_reset_password: Boolean(user.must_reset_password),
      token_balance: parseFloat(user.token_balance || 0),
      token: generateToken(user.id, user.role),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Send a one-time login OTP email for Forgot Password recovery
// @route   POST /api/auth/forgot-password
// @access  Public
const sendForgotPasswordOtp = async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400);
      throw new Error('Please enter a valid email address.');
    }

    const { rows: users } = await db.query(
      'SELECT id, username, email, role FROM users WHERE LOWER(email) = $1',
      [email]
    );
    if (users.length === 0) {
      res.status(404);
      throw new Error('No account found with that email address.');
    }
    const user = users[0];

    const otpCode = String(crypto.randomInt(100000, 1000000));
    await db.query(
      "UPDATE email_otps SET used = TRUE WHERE LOWER(email) = $1 AND purpose = 'FORGOT_LOGIN' AND used = FALSE",
      [email]
    );
    await db.query(
      `INSERT INTO email_otps (email, otp_code, purpose, expires_at)
       VALUES ($1, $2, 'FORGOT_LOGIN', NOW() + INTERVAL '10 minutes')`,
      [email, otpCode]
    );

    const mailResult = await sendOtpEmail({
      to: email,
      username: user.username,
      otpCode,
      purpose: 'FORGOT_LOGIN',
    });

    if (!mailResult.sent) {
      res.status(502);
      throw new Error(`Failed to send one-time login email: ${mailResult.error || 'Email delivery failed.'}`);
    }

    const payload = {
      message: mailResult.channel === 'dev_console'
        ? 'One-time login OTP generated (check backend console or preview code).'
        : `One-time login OTP sent to ${email}! Check your Inbox or Spam folder.`,
      email,
      expires_in_minutes: 10,
      delivery: mailResult.channel,
    };
    if (mailResult.channel === 'dev_console' && process.env.NODE_ENV !== 'production') {
      payload.dev_otp = otpCode;
    }

    await logAudit({
      section: 'AUTH',
      action: 'FORGOT_PASSWORD_OTP_SENT',
      req,
      actor: user,
      targetType: 'user',
      targetId: user.id,
      summary: `Password recovery OTP sent to ${user.email}`,
      metadata: { delivery: mailResult.channel },
    });

    res.status(200).json(payload);
  } catch (error) {
    next(error);
  }
};

// @desc    Verify one-time email OTP and log user in with must_reset_password flag
// @route   POST /api/auth/otp-login
// @access  Public
const verifyForgotPasswordOtpLogin = async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const otp = String(req.body.otp || '').trim();

    if (!isValidEmail(email)) {
      res.status(400);
      throw new Error('Please enter a valid email address.');
    }
    if (!/^\d{6}$/.test(otp)) {
      res.status(400);
      throw new Error('Please enter the 6-digit one-time login OTP.');
    }

    const { rows: users } = await db.query('SELECT * FROM users WHERE LOWER(email) = $1', [email]);
    if (users.length === 0) {
      res.status(404);
      throw new Error('No account found with that email address.');
    }

    const { rows: otpRows } = await db.query(
      `SELECT *, (expires_at < NOW()) AS is_expired FROM email_otps
       WHERE LOWER(email) = $1 AND purpose = 'FORGOT_LOGIN' AND used = FALSE
       ORDER BY created_at DESC LIMIT 1`,
      [email]
    );

    if (otpRows.length === 0) {
      res.status(400);
      throw new Error('No active one-time login OTP found. Please request a new code.');
    }

    const latestOtp = otpRows[0];
    if (latestOtp.is_expired) {
      res.status(400);
      throw new Error('One-time login OTP has expired. Please request a new code.');
    }
    if (latestOtp.attempts >= 5) {
      res.status(400);
      throw new Error('Too many incorrect OTP attempts. Please request a new code.');
    }
    if (latestOtp.otp_code !== otp) {
      await db.query('UPDATE email_otps SET attempts = attempts + 1 WHERE id = $1', [latestOtp.id]);
      res.status(400);
      throw new Error('Invalid one-time login OTP. Please check your email and try again.');
    }

    // Consume OTP (strictly one-time login) and require password reset
    await db.query('UPDATE email_otps SET used = TRUE WHERE id = $1', [latestOtp.id]);
    const { rows: updatedRows } = await db.query(
      `UPDATE users
       SET must_reset_password = TRUE, is_email_verified = TRUE
       WHERE id = $1
       RETURNING id, username, email, role, avatar_url, bio, is_profile_completed, is_email_verified, must_reset_password, COALESCE(token_balance, 0) AS token_balance`,
      [users[0].id]
    );

    const user = updatedRows[0];
    await logAudit({
      section: 'AUTH',
      action: 'OTP_RECOVERY_LOGIN',
      req,
      actor: user,
      targetType: 'user',
      targetId: user.id,
      summary: `${user.username} signed in via one-time recovery OTP`,
    });
    res.json({
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      avatar_url: user.avatar_url || '',
      bio: user.bio || '',
      is_profile_completed: Boolean(user.is_profile_completed),
      is_email_verified: Boolean(user.is_email_verified),
      must_reset_password: true,
      token_balance: parseFloat(user.token_balance || 0),
      token: generateToken(user.id, user.role),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Reset password after one-time OTP login (or while authenticated)
// @route   POST /api/auth/reset-password
// @access  Private
const resetPasswordAfterOtp = async (req, res, next) => {
  try {
    const newPassword = String(req.body.newPassword || req.body.password || '');
    const pwdErr = validateStrongPassword(newPassword);
    if (pwdErr) {
      res.status(400);
      throw new Error(pwdErr);
    }

    const salt = await bcrypt.genSalt(10);
    const hashed = await bcrypt.hash(newPassword, salt);

    await db.query(
      'UPDATE users SET password_hash = $1, must_reset_password = FALSE WHERE id = $2',
      [hashed, req.user.id]
    );

    res.json({
      message: 'Your password has been reset successfully!',
      must_reset_password: false,
    });

    await logAudit({
      section: 'AUTH',
      action: 'PASSWORD_RESET',
      req,
      targetType: 'user',
      targetId: req.user.id,
      summary: `${req.user.username} reset password after OTP recovery`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Change password for authenticated user (verifies current password)
// @route   POST /api/auth/change-password
// @access  Private
const changePassword = async (req, res, next) => {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');

    if (!currentPassword || !newPassword) {
      res.status(400);
      throw new Error('Please enter both your current password and new password.');
    }

    const { rows } = await db.query('SELECT id, password_hash FROM users WHERE id = $1', [req.user.id]);
    if (rows.length === 0) {
      res.status(404);
      throw new Error('User not found.');
    }

    const isMatch = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!isMatch) {
      res.status(401);
      throw new Error('Current password is incorrect.');
    }

    if (currentPassword === newPassword) {
      res.status(400);
      throw new Error('New password must be different from your current password.');
    }

    const pwdErr = validateStrongPassword(newPassword);
    if (pwdErr) {
      res.status(400);
      throw new Error(pwdErr);
    }

    const salt = await bcrypt.genSalt(10);
    const hashed = await bcrypt.hash(newPassword, salt);

    await db.query(
      'UPDATE users SET password_hash = $1, must_reset_password = FALSE WHERE id = $2',
      [hashed, req.user.id]
    );

    res.json({
      message: 'Password updated successfully!',
      must_reset_password: false,
    });

    await logAudit({
      section: 'AUTH',
      action: 'PASSWORD_CHANGED',
      req,
      targetType: 'user',
      targetId: req.user.id,
      summary: `${req.user.username} changed account password`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get user data
// @route   GET /api/auth/me
// @access  Private
const getMe = async (req, res, next) => {
  try {
    res.status(200).json(req.user);
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
