const path = require('path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'getse_db',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
});

pool.on('connect', () => {
  console.log('Connected to PostgreSQL database');
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
  process.exit(-1);
});

// Safe idempotent schema upgrades for market price cap, 15% tax, pricing columns, and GETSE Token Wallet
const readyPromise = (async () => {
  try {
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS base_price NUMERIC`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS tax_amount NUMERIC DEFAULT 0`);
    await pool.query(`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS max_book_price NUMERIC DEFAULT 500`);
    await pool.query(`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS tax_rate_pct NUMERIC DEFAULT 15`);
    await pool.query(`UPDATE platform_settings SET max_book_price = COALESCE(max_book_price, 500), tax_rate_pct = COALESCE(tax_rate_pct, 15)`);

    // GETSE Token Wallet schema (1 ETB = 1 GETSE Token)
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS token_balance NUMERIC(12, 2) DEFAULT 0.00`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS token_transactions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        tx_type VARCHAR(30) NOT NULL,
        amount NUMERIC(12, 2) NOT NULL,
        tokens NUMERIC(12, 2) NOT NULL,
        provider VARCHAR(40),
        gateway VARCHAR(40) DEFAULT 'CHAPA_TEST',
        tx_ref VARCHAR(120) UNIQUE NOT NULL,
        chapa_checkout_url TEXT,
        status VARCHAR(30) DEFAULT 'PENDING',
        book_id INTEGER REFERENCES books(id) ON DELETE SET NULL,
        meta_note TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    // Email OTP verification & one-time login password reset schema
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_email_verified BOOLEAN DEFAULT TRUE`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS must_reset_password BOOLEAN DEFAULT FALSE`);
    // Fayda National ID (VeriFayda / eSignet OIDC) author verification schema
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS fayda_verified BOOLEAN DEFAULT FALSE`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS fayda_sub VARCHAR(160)`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS fayda_fan_masked VARCHAR(32)`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS fayda_verified_name VARCHAR(200)`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS fayda_verified_phone VARCHAR(40)`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS fayda_verified_at TIMESTAMP`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS fayda_auth_sessions (
        state VARCHAR(96) PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        code_verifier VARCHAR(160) NOT NULL,
        nonce VARCHAR(96) NOT NULL,
        return_to TEXT,
        mode VARCHAR(30) DEFAULT 'TEST',
        test_code VARCHAR(96),
        test_otp VARCHAR(12),
        test_fan VARCHAR(32),
        test_full_name VARCHAR(200),
        test_phone VARCHAR(40),
        status VARCHAR(30) DEFAULT 'PENDING',
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    // Governmental (National) book schema
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS is_government_book BOOLEAN DEFAULT FALSE`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS gov_institution VARCHAR(200)`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS gov_verified BOOLEAN DEFAULT FALSE`);
    // Automated content checking & Admin pending-book review columns
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS manuscript_text_hash VARCHAR(64)`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS manuscript_fingerprint JSONB DEFAULT '[]'::jsonb`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS admin_review_notes TEXT`);
    // Support full AI SVG cover data URLs
    try {
      await pool.query(`ALTER TABLE books ALTER COLUMN cover_image_url TYPE TEXT`);
    } catch (colErr) {
      console.warn('cover_image_url migration notice:', colErr.message);
    }

    // Ensure Admin account exists WITHOUT overwriting an already-changed password on every restart
    const adminEmail = (process.env.ADMIN_EMAIL || 'getse136@gmail.com').trim().toLowerCase();
    const forceResetAdmin = String(process.env.FORCE_RESET_ADMIN_PASSWORD || '').toLowerCase() === 'true';
    const existingGetseAdmin = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [adminEmail]);

    if (existingGetseAdmin.rows.length > 0) {
      if (forceResetAdmin && process.env.ADMIN_PASSWORD) {
        const adminHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 10);
        await pool.query(
          "UPDATE users SET password_hash = $1, role = 'ADMIN', is_email_verified = TRUE WHERE LOWER(email) = $2",
          [adminHash, adminEmail]
        );
      } else {
        await pool.query(
          "UPDATE users SET role = 'ADMIN', is_email_verified = TRUE WHERE LOWER(email) = $1",
          [adminEmail]
        );
      }
    } else {
      const adminPassword = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === 'production' ? '' : 'password123');
      if (!adminPassword) {
        console.warn('ADMIN_PASSWORD is not set in production; skipping initial admin seed.');
      } else {
        const adminHash = await bcrypt.hash(adminPassword, 10);
        const legacyAdmin = await pool.query("SELECT id FROM users WHERE LOWER(email) = 'admin@getse.com'");
        if (legacyAdmin.rows.length > 0) {
          await pool.query(
            "UPDATE users SET email = $1, password_hash = $2, role = 'ADMIN', is_email_verified = TRUE WHERE id = $3",
            [adminEmail, adminHash, legacyAdmin.rows[0].id]
          );
        } else {
          await pool.query(
            `INSERT INTO users (username, email, password_hash, role, is_email_verified)
             VALUES ($1, $2, $3, 'ADMIN', TRUE)
             ON CONFLICT (username) DO UPDATE
             SET email = EXCLUDED.email,
                 password_hash = EXCLUDED.password_hash,
                 role = 'ADMIN',
                 is_email_verified = TRUE`,
            ['getse_admin', adminEmail, adminHash]
          );
        }
      }
    }
    console.log(`Admin account ready: ${adminEmail}`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS email_otps (
        id SERIAL PRIMARY KEY,
        email VARCHAR(150) NOT NULL,
        otp_code VARCHAR(10) NOT NULL,
        purpose VARCHAR(30) DEFAULT 'REGISTER',
        expires_at TIMESTAMP NOT NULL,
        used BOOLEAN DEFAULT FALSE,
        attempts INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS author_withdrawals (
        id SERIAL PRIMARY KEY,
        author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        amount NUMERIC(12, 2) NOT NULL,
        channel VARCHAR(20) NOT NULL,
        account_number VARCHAR(60) NOT NULL,
        status VARCHAR(30) DEFAULT 'PENDING',
        payout_method VARCHAR(30),
        payout_ref VARCHAR(120),
        chapa_reference VARCHAR(120),
        admin_note TEXT,
        processed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        processed_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        section VARCHAR(40) NOT NULL,
        action VARCHAR(80) NOT NULL,
        status VARCHAR(20) DEFAULT 'SUCCESS',
        actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        actor_name VARCHAR(120),
        actor_email VARCHAR(150),
        actor_role VARCHAR(30) DEFAULT 'PUBLIC',
        target_type VARCHAR(50),
        target_id VARCHAR(80),
        summary TEXT NOT NULL,
        metadata JSONB DEFAULT '{}'::jsonb,
        ip_address VARCHAR(64),
        user_agent TEXT,
        method VARCHAR(10),
        path VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_audit_logs_section_created ON audit_logs (section, created_at DESC)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created ON audit_logs (actor_id, created_at DESC)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC)`);
  } catch (e) {
    console.warn('Schema auto-migration skipped:', e.message);
  }
})();

module.exports = {
  query: (text, params) => pool.query(text, params),
  getClient: () => pool.connect(),
  ready: readyPromise,
};
