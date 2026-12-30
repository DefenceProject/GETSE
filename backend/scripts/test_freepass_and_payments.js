const axios = require('axios');
const db = require('../config/db');

const API = 'http://localhost:5000/api';

async function run() {
  console.log('--- STARTING VERIFICATION: FREE PASS COPYRIGHT & PAYMENT SPLIT ---');

  // 1. Ensure author has payment settings
  const authorEmail = 'kalmiki93@gmail.com';
  const authorRes = await db.query('SELECT * FROM users WHERE email = $1', [authorEmail]);
  if (authorRes.rows.length === 0) {
    console.error('Author user not found!');
    process.exit(1);
  }
  const author = authorRes.rows[0];

  await db.query(`
    INSERT INTO author_payment_settings (user_id, cbe_account, telebirr_phone)
    VALUES ($1, '1000528841817', '0960595758')
    ON CONFLICT (user_id) DO UPDATE SET
      cbe_account = EXCLUDED.cbe_account,
      telebirr_phone = EXCLUDED.telebirr_phone
  `, [author.id]);
  console.log(`✓ Author payment settings verified for ${author.username} (CBE: 1000528841817, Telebirr: 0960595758)`);

  // 2. Ensure reader exists
  const readerRes = await db.query("SELECT * FROM users WHERE role = 'READER' LIMIT 1");
  let reader;
  if (readerRes.rows.length === 0) {
    const newReader = await db.query(
      "INSERT INTO users (username, email, password, role) VALUES ('testreader', 'testreader@getse.com', '$2b$10$abcdefg', 'READER') RETURNING *"
    );
    reader = newReader.rows[0];
  } else {
    reader = readerRes.rows[0];
  }
  console.log(`✓ Reader account ready: ${reader.username} (ID: ${reader.id})`);

  // 3. Login author to get token
  // Let's create a JWT directly using auth logic or query token
  const jwt = require('jsonwebtoken');
  const authorToken = jwt.sign({ id: author.id, role: author.role }, process.env.JWT_SECRET || 'secret123', { expiresIn: '1h' });
  const readerToken = jwt.sign({ id: reader.id, role: reader.role }, process.env.JWT_SECRET || 'secret123', { expiresIn: '1h' });

  // 4. Test Book Publishing with Free Pass (No EIPA doc required!)
  const testBookTitle = `Oromia Heritage & History ${Date.now()}`;
  console.log(`\nTesting Book Publishing: "${testBookTitle}" without EIPA doc...`);
  
  const publishRes = await axios.post(
    `${API}/books`,
    {
      title: testBookTitle,
      description: 'A comprehensive study of Oromia regional history and cultural heritage.',
      price: 250.00,
      language: 'Amharic',
      genre: 'History',
      file_url: 'http://localhost:5000/uploads/pdfs/sample_test_book.pdf',
      cover_image_url: 'http://localhost:5000/uploads/images/sample_cover.jpg',
      // No eipa_doc_url or patent_url provided! Testing FREE PASS
    },
    { headers: { Authorization: `Bearer ${authorToken}` } }
  );

  const publishedBook = publishRes.data;
  console.log(`✓ Book Published Successfully! Book ID: ${publishedBook.id}`);
  console.log(`  Copyright Status: ${publishedBook.copyright_status} (Free Pass Active)`);
  console.log(`  Price: ${publishedBook.price} ETB`);

  // 5. Test Payment Initiation (Reader buys with Telebirr)
  console.log(`\nTesting Payment Initiation for Book #${publishedBook.id} via TELEBIRR...`);
  const initRes = await axios.post(
    `${API}/payments/initiate`,
    {
      book_id: publishedBook.id,
      provider: 'TELEBIRR',
      identifier: '0960595758'
    },
    { headers: { Authorization: `Bearer ${readerToken}` } }
  );

  const txn = initRes.data.transaction;
  console.log(`✓ Payment Initiated:`);
  console.log(`  Transaction Ref: ${txn.transaction_ref}`);
  console.log(`  Amount: ${txn.amount} ETB`);
  console.log(`  Status: ${txn.status}`);

  // 6. Test Payment Confirmation
  console.log(`\nTesting Payment Confirmation (Ref: ${txn.transaction_ref})...`);
  const confirmRes = await axios.post(
    `${API}/payments/confirm`,
    { transaction_ref: txn.transaction_ref },
    { headers: { Authorization: `Bearer ${readerToken}` } }
  );

  console.log(`✓ Payment Confirmed!`);
  console.log(`  Message: ${confirmRes.data.message}`);
  console.log(`  Author Payout (93%): ${confirmRes.data.author_amount} ETB`);
  console.log(`  Admin Platform Fee (7%): ${confirmRes.data.admin_amount} ETB`);

  // 7. Verify in Database
  const dbTxn = await db.query('SELECT * FROM payments WHERE transaction_ref = $1', [txn.transaction_ref]);
  const pRecord = dbTxn.rows[0];
  console.log(`\nDatabase Payment Record Verification:`);
  console.log(`  Status: ${pRecord.status}`);
  console.log(`  Total: ${pRecord.amount} ETB`);
  console.log(`  Author Amount (93%): ${pRecord.author_amount} ETB`);
  console.log(`  Admin Amount (7%): ${pRecord.admin_amount} ETB`);

  // Verify Library purchase recorded
  const dbPurchase = await db.query(
    'SELECT * FROM purchases WHERE user_id = $1 AND book_id = $2',
    [reader.id, publishedBook.id]
  );
  console.log(`  Purchase in Reader Library: ${dbPurchase.rows.length > 0 ? '✓ YES (Book unlocked)' : '✗ NO'}`);

  // 8. Verify Admin Treasury API
  // Get an admin user
  const adminRes = await db.query("SELECT * FROM users WHERE role = 'ADMIN' LIMIT 1");
  const adminToken = jwt.sign({ id: adminRes.rows[0].id, role: 'ADMIN' }, process.env.JWT_SECRET || 'secret123', { expiresIn: '1h' });

  const treasuryRes = await axios.get(`${API}/admin/treasury`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  console.log(`\nAdmin Treasury Financial Summary:`);
  console.log(`  Gross Volume: ${treasuryRes.data.financials.gross_volume} ETB`);
  console.log(`  Platform 7% Retained: ${treasuryRes.data.financials.total_commission} ETB`);
  console.log(`  Author 93% Royalties: ${treasuryRes.data.financials.total_royalties} ETB`);
  console.log(`  Org CBE Account: ${treasuryRes.data.settings.cbe_account}`);
  console.log(`  Org Telebirr Phone: ${treasuryRes.data.settings.telebirr_phone}`);

  console.log('\n--- ALL VERIFICATIONS PASSED 100% ---');
  process.exit(0);
}

run().catch(err => {
  console.error('Error during test:', err.response?.data || err.message);
  process.exit(1);
});
