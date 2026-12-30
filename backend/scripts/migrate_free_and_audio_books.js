const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const db = require('../config/db');

async function migrate() {
  console.log('🔄 Running Free Books & Audiobooks Migration...');

  // 1. Add audio_url, book_type, audio_duration, is_free to books
  await db.query(`
    ALTER TABLE books
      ADD COLUMN IF NOT EXISTS audio_url TEXT,
      ADD COLUMN IF NOT EXISTS book_type VARCHAR(20) DEFAULT 'EBOOK',
      ADD COLUMN IF NOT EXISTS audio_duration INTEGER DEFAULT 0,
      ADD COLUMN IF NOT EXISTS is_free BOOLEAN DEFAULT FALSE;
  `);
  console.log('✅ books table updated with audio_url, book_type, audio_duration, is_free');

  // Update existing books: if price is 0, set is_free = true
  await db.query(`
    UPDATE books SET is_free = TRUE WHERE price <= 0;
  `);

  console.log('✅ Existing books checked for free status');

  process.exit(0);
}

migrate().catch(err => {
  console.error('Migration error:', err);
  process.exit(1);
});
