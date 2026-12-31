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

// Safe idempotent full-schema bootstrap + upgrades (safe on both empty Railway DB and existing DBs)
const readyPromise = (async () => {
  try {
    // 1. Core enum & tables (non-destructive: IF NOT EXISTS / duplicate_object guard)
    await pool.query(`
      DO $$ BEGIN
        CREATE TYPE user_role AS ENUM ('AUTHOR', 'READER', 'ADMIN');
      EXCEPTION
        WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(100) UNIQUE NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        role user_role DEFAULT 'READER',
        avatar_url TEXT,
        bio TEXT,
        is_profile_completed BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_profile_completed BOOLEAN DEFAULT FALSE`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS books (
        id SERIAL PRIMARY KEY,
        author_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        cover_image_url TEXT,
        file_url VARCHAR(255) NOT NULL,
        patent_url VARCHAR(255),
        price DECIMAL(10, 2) DEFAULT 0.00,
        language VARCHAR(50) DEFAULT 'Amharic',
        genre VARCHAR(50),
        published_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS genre VARCHAR(50)`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS audio_url TEXT`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS book_type VARCHAR(20) DEFAULT 'EBOOK'`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS audio_duration INTEGER DEFAULT 0`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS is_free BOOLEAN DEFAULT FALSE`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS copyright_status VARCHAR(30) DEFAULT 'APPROVED'`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS copyright_score DECIMAL(5, 2) DEFAULT 0.00`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS copyright_details JSONB DEFAULT '{}'::jsonb`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS content_hash VARCHAR(64)`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS eipa_reg_number VARCHAR(100)`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS eipa_status VARCHAR(30) DEFAULT 'EIPA_PENDING'`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS eipa_doc_url VARCHAR(255)`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS base_price NUMERIC`);
    await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS tax_amount NUMERIC DEFAULT 0`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS purchases (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        book_id INTEGER REFERENCES books(id) ON DELETE CASCADE,
        purchase_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, book_id)
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS recommendations (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        book_id INTEGER REFERENCES books(id) ON DELETE CASCADE,
        score DECIMAL(5, 4) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS payments (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        book_id INTEGER REFERENCES books(id) ON DELETE CASCADE,
        amount DECIMAL(10, 2) NOT NULL,
        provider VARCHAR(50) NOT NULL,
        transaction_ref VARCHAR(100) UNIQUE NOT NULL,
        status VARCHAR(50) DEFAULT 'COMPLETED',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS author_amount NUMERIC(10, 2)`);
    await pool.query(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS admin_amount NUMERIC(10, 2)`);
    await pool.query(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS payout_status VARCHAR(20) DEFAULT 'SETTLED'`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        type VARCHAR(50) DEFAULT 'info',
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS reviews (
        id SERIAL PRIMARY KEY,
        book_id INTEGER REFERENCES books(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
        comment TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (book_id, user_id)
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS review_replies (
        id SERIAL PRIMARY KEY,
        review_id INTEGER UNIQUE REFERENCES reviews(id) ON DELETE CASCADE,
        author_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        reply TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS author_payment_settings (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        cbe_account VARCHAR(20),
        telebirr_phone VARCHAR(15),
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS copyright_reports (
        id SERIAL PRIMARY KEY,
        book_id INTEGER REFERENCES books(id) ON DELETE CASCADE,
        reporter_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reason VARCHAR(100) NOT NULL,
        details TEXT,
        status VARCHAR(30) DEFAULT 'PENDING',
        admin_notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        resolved_at TIMESTAMP
      )
    `);
    await pool.query(`ALTER TABLE copyright_reports ADD COLUMN IF NOT EXISTS admin_notes TEXT`);
    await pool.query(`ALTER TABLE copyright_reports ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMP`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS platform_settings (
        id SERIAL PRIMARY KEY,
        cbe_account VARCHAR(60) DEFAULT '1000528841817',
        cbe_account_name VARCHAR(150) DEFAULT 'GETSE Platform',
        telebirr_phone VARCHAR(40) DEFAULT '0960595758',
        telebirr_merchant_name VARCHAR(150) DEFAULT 'GETSE Marketplace',
        platform_commission_pct NUMERIC(5, 2) DEFAULT 7.00,
        max_book_price NUMERIC(12, 2) DEFAULT 500.00,
        tax_rate_pct NUMERIC(5, 2) DEFAULT 15.00,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS max_book_price NUMERIC DEFAULT 500`);
    await pool.query(`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS tax_rate_pct NUMERIC DEFAULT 15`);
    const psCount = await pool.query(`SELECT COUNT(*)::int AS cnt FROM platform_settings`);
    if (psCount.rows[0].cnt === 0) {
      await pool.query(`
        INSERT INTO platform_settings (cbe_account, cbe_account_name, telebirr_phone, telebirr_merchant_name, platform_commission_pct, max_book_price, tax_rate_pct)
        VALUES ('1000528841817', 'GETSE Platform', '0960595758', 'GETSE Marketplace', 7.00, 500.00, 15.00)
      `);
    } else {
      await pool.query(`UPDATE platform_settings SET max_book_price = COALESCE(max_book_price, 500), tax_rate_pct = COALESCE(tax_rate_pct, 15)`);
    }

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
