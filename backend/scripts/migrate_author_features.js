/**
 * Migration: author features
 * Adds:  author_payment_settings, review_replies
 * Alters: payments — adds author_amount, admin_amount columns
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { Pool } = require('pg');

const pool = new Pool({
  user:     process.env.DB_USER     || 'postgres',
  host:     process.env.DB_HOST     || 'localhost',
  database: process.env.DB_NAME     || 'getse_db',
  password: process.env.DB_PASSWORD || 'password',
  port:     parseInt(process.env.DB_PORT) || 5432,
});

async function migrate() {
  const client = await pool.connect();
  try {
    console.log('🔄 Running author features migration...');

    // 1. author_payment_settings
    await client.query(`
      CREATE TABLE IF NOT EXISTS author_payment_settings (
        user_id        INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        cbe_account    VARCHAR(20),
        telebirr_phone VARCHAR(15),
        updated_at     TIMESTAMP DEFAULT NOW()
      )
    `);
    console.log('✅  author_payment_settings table ready');

    // 2. review_replies
    await client.query(`
      CREATE TABLE IF NOT EXISTS review_replies (
        id         SERIAL PRIMARY KEY,
        review_id  INTEGER UNIQUE REFERENCES reviews(id) ON DELETE CASCADE,
        author_id  INTEGER REFERENCES users(id) ON DELETE CASCADE,
        reply      TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    console.log('✅  review_replies table ready');

    // 3. payments — add author_amount / admin_amount columns (idempotent)
    await client.query(`
      ALTER TABLE payments
        ADD COLUMN IF NOT EXISTS author_amount NUMERIC(10,2),
        ADD COLUMN IF NOT EXISTS admin_amount  NUMERIC(10,2)
    `);
    console.log('✅  payments.author_amount / admin_amount columns ready');

    // 4. Back-fill existing COMPLETED payments with 93/7 split
    await client.query(`
      UPDATE payments
         SET author_amount = ROUND(amount * 0.93, 2),
             admin_amount  = ROUND(amount * 0.07, 2)
       WHERE status = 'COMPLETED'
         AND author_amount IS NULL
    `);
    console.log('✅  Back-filled existing completed payments with 93/7 split');

    console.log('\n🎉 Migration complete!');
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
