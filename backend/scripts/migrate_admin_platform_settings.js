const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const db = require('../config/db');

async function migrate() {
  console.log('🔄 Running Admin Platform Settings & Copyright Reports Migration...');

  // 1. Create platform_settings table
  await db.query(`
    CREATE TABLE IF NOT EXISTS platform_settings (
      key VARCHAR(50) PRIMARY KEY,
      value TEXT NOT NULL,
      description TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);
  console.log('✅ platform_settings table ready');

  // 2. Seed initial organizational banking & payout accounts
  const initialSettings = [
    { key: 'cbe_account', value: '1000528841817', description: 'Commercial Bank of Ethiopia (CBE) Organizational Account for 7% Commission' },
    { key: 'cbe_account_name', value: 'GETSE Digital Library PLC', description: 'Account Holder Name for CBE Birr' },
    { key: 'telebirr_phone', value: '0960595758', description: 'Organizational Telebirr Phone / Merchant ID' },
    { key: 'telebirr_merchant_name', value: 'GETSE Digital Platform', description: 'Telebirr Merchant Name' },
    { key: 'platform_commission_pct', value: '7.0', description: 'Platform fee percentage retained on book sales' },
    { key: 'author_share_pct', value: '93.0', description: 'Author revenue share percentage' },
  ];

  for (const s of initialSettings) {
    await db.query(`
      INSERT INTO platform_settings (key, value, description, updated_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (key) DO NOTHING;
    `, [s.key, s.value, s.description]);
  }
  console.log('✅ Initial organizational settings seeded');

  // 3. Ensure copyright_reports table has admin_notes and resolved_at
  await db.query(`
    CREATE TABLE IF NOT EXISTS copyright_reports (
      id SERIAL PRIMARY KEY,
      book_id INTEGER REFERENCES books(id) ON DELETE CASCADE,
      reporter_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reason VARCHAR(100) NOT NULL,
      details TEXT,
      status VARCHAR(20) DEFAULT 'PENDING',
      admin_notes TEXT,
      created_at TIMESTAMP DEFAULT NOW(),
      resolved_at TIMESTAMP
    );
  `);

  await db.query(`
    ALTER TABLE copyright_reports
      ADD COLUMN IF NOT EXISTS admin_notes TEXT,
      ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMP;
  `);
  console.log('✅ copyright_reports table updated');

  // 4. Ensure payments table has payout_status
  await db.query(`
    ALTER TABLE payments
      ADD COLUMN IF NOT EXISTS payout_status VARCHAR(20) DEFAULT 'SETTLED';
  `);
  console.log('✅ payments.payout_status column ready');

  console.log('\n🎉 Admin migration completed successfully!');
  process.exit(0);
}

migrate().catch(err => {
  console.error('❌ Migration error:', err);
  process.exit(1);
});
