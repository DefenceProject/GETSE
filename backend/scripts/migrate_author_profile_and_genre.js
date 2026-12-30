const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const db = require('../config/db');

async function migrate() {
  console.log('🔄 Running author profile & genre migration...');

  // 1. Add avatar_url, bio, is_profile_completed to users table
  await db.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS avatar_url TEXT,
      ADD COLUMN IF NOT EXISTS bio TEXT,
      ADD COLUMN IF NOT EXISTS is_profile_completed BOOLEAN DEFAULT FALSE;
  `);
  console.log('✅ users columns (avatar_url, bio, is_profile_completed) added');

  // 2. Add genre to books table
  await db.query(`
    ALTER TABLE books
      ADD COLUMN IF NOT EXISTS genre VARCHAR(50);
  `);
  console.log('✅ books column (genre) added');

  // 3. Set default genres for existing books if null
  await db.query(`
    UPDATE books
    SET genre = 'History'
    WHERE id = 1 AND genre IS NULL;
  `);
  await db.query(`
    UPDATE books
    SET genre = 'Fiction'
    WHERE id = 2 AND genre IS NULL;
  `);
  await db.query(`
    UPDATE books
    SET genre = 'Fiction'
    WHERE genre IS NULL;
  `);
  console.log('✅ Backfilled genres for existing books');

  console.log('\n🎉 Migration completed successfully!');
  process.exit(0);
}

migrate().catch(err => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
