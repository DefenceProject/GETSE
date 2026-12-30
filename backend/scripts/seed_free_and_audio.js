const pool = require('../config/db');

async function seed() {
  try {
    // 1. Create a Free eBook
    const freeRes = await pool.query(`
      INSERT INTO books (title, description, price, language, genre, file_url, cover_image_url, author_id, copyright_status, book_type, is_free)
      VALUES (
        'የአባቶች ምክር (Father''s Counsel)',
        'የጥበብ እና የሞራል ምክሮች ለትውልድ የቀረቡ - በነፃ የተበረከተ መጽሐፍ።',
        0,
        'Amharic',
        'Philosophy',
        'http://localhost:5000/uploads/pdfs/sample_fathers_counsel.pdf',
        'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=400',
        1,
        'APPROVED',
        'EBOOK',
        true
      )
      RETURNING id, title, price, is_free, book_type
    `);
    console.log('Free book inserted:', freeRes.rows[0]);

    // 2. Create an Audiobook
    const audioRes = await pool.query(`
      INSERT INTO books (title, description, price, language, genre, file_url, audio_url, cover_image_url, author_id, copyright_status, book_type, is_free, audio_duration)
      VALUES (
        'ተረትና ምሳሌ (Ethiopian Fables & Audio Tales)',
        'የጥንት የኢትዮጵያ ተረቶች እና ምሳሌያዊ አነጋገሮች በድምጽ የተቀረፀ መጽሐፍ።',
        85.00,
        'Amharic',
        'Children',
        'http://localhost:5000/uploads/pdfs/sample_tales.pdf',
        'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
        'https://images.unsplash.com/photo-1478737270239-2f02b77fc618?auto=format&fit=crop&q=80&w=400',
        1,
        'APPROVED',
        'AUDIOBOOK',
        false,
        360
      )
      RETURNING id, title, price, is_free, book_type, audio_url
    `);
    console.log('Audiobook inserted:', audioRes.rows[0]);

    console.log('Successfully seeded sample free book and audiobook!');
  } catch (err) {
    console.error('Seeding error:', err.message);
  } finally {
    await pool.end();
  }
}

seed();
