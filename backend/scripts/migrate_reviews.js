const db = require('../config/db');

async function migrateReviews() {
  console.log('--- Starting Reviews & Copyright Reports Migration ---');
  try {
    // 1. Create reviews table
    await db.query(`
      CREATE TABLE IF NOT EXISTS reviews (
        id SERIAL PRIMARY KEY,
        book_id INTEGER REFERENCES books(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
        comment TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (book_id, user_id)
      );
    `);
    console.log('✓ reviews table created or verified.');

    // 2. Create copyright_reports table
    await db.query(`
      CREATE TABLE IF NOT EXISTS copyright_reports (
        id SERIAL PRIMARY KEY,
        book_id INTEGER REFERENCES books(id) ON DELETE CASCADE,
        reporter_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reason VARCHAR(100) NOT NULL,
        details TEXT NOT NULL,
        status VARCHAR(30) DEFAULT 'PENDING',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('✓ copyright_reports table created or verified.');

    // 3. Seed sample reviews if empty
    const countRes = await db.query('SELECT COUNT(*) FROM reviews');
    if (parseInt(countRes.rows[0].count) === 0) {
      // Find books and users
      const books = await db.query('SELECT id, title FROM books LIMIT 3');
      const users = await db.query('SELECT id, username FROM users WHERE role = $1 LIMIT 2', ['READER']);

      if (books.rows.length > 0 && users.rows.length > 0) {
        const reader = users.rows[0];
        const sampleReviews = [
          {
            book_id: books.rows[0].id,
            user_id: reader.id,
            rating: 5,
            comment: 'በጣም አስደናቂ እና አስተማሪ መጽሐፍ ነው። ለሁሉም አንባቢዎች እመክራለሁ! (Wonderful and educational book, highly recommended!)'
          }
        ];

        if (books.rows.length > 1) {
          sampleReviews.push({
            book_id: books.rows[1].id,
            user_id: reader.id,
            rating: 4,
            comment: 'Great storyline and very well written. Looking forward to more from this author.'
          });
        }

        for (const rev of sampleReviews) {
          await db.query(`
            INSERT INTO reviews (book_id, user_id, rating, comment)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (book_id, user_id) DO NOTHING
          `, [rev.book_id, rev.user_id, rev.rating, rev.comment]);
        }
        console.log(`✓ Seeded ${sampleReviews.length} sample reviews.`);
      }
    } else {
      console.log(`✓ reviews table already contains ${countRes.rows[0].count} entries.`);
    }

    console.log('--- Migration Complete Successfully ---');
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  } finally {
    process.exit(0);
  }
}

migrateReviews();
