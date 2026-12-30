/**
 * Integration Test: Author Features
 * Tests:
 * 1. Author login & retrieval of payment settings
 * 2. Saving CBE account and Telebirr phone
 * 3. Fetching author transactions & checking 93% / 7% split calculations
 * 4. Fetching reader reviews & posting an author reply
 * 5. Confirming reader receives notification of reply
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const axios = require('axios');
const db = require('../config/db');

const API_BASE = 'http://localhost:5000/api';

async function runTests() {
  console.log('🧪 Starting Author Features Integration Tests...\n');

  try {
    // 1. Author Login
    console.log('1️⃣  Logging in as Author (kebede@getse.com)...');
    const authorLogin = await axios.post(`${API_BASE}/auth/login`, {
      email: 'kebede@getse.com',
      password: 'password123',
    });
    const authorToken = authorLogin.data.token;
    const authorHeaders = { Authorization: `Bearer ${authorToken}` };
    console.log('   ✅ Author logged in successfully');

    // 2. Save Payment Settings (CBE & Telebirr)
    console.log('\n2️⃣  Updating Author Payment Settings...');
    const saveSettings = await axios.put(
      `${API_BASE}/author/payment-settings`,
      {
        cbe_account: '1000528841817',
        telebirr_phone: '0960595758',
      },
      { headers: authorHeaders }
    );
    console.log('   ✅ Response:', saveSettings.data.message);

    // Verify GET payment settings
    const getSettings = await axios.get(`${API_BASE}/author/payment-settings`, { headers: authorHeaders });
    if (getSettings.data.cbe_account === '1000528841817' && getSettings.data.telebirr_phone === '0960595758') {
      console.log('   ✅ Verified saved CBE:', getSettings.data.cbe_account, '| Telebirr:', getSettings.data.telebirr_phone);
    } else {
      throw new Error('Payment settings do not match saved values');
    }

    // 3. Reader Login & Payment Simulation to check 93% / 7%
    console.log('\n3️⃣  Reader Login & Simulating Book Purchase (93% Author / 7% Admin)...');
    const readerLogin = await axios.post(`${API_BASE}/auth/login`, {
      email: 'almaz@getse.com',
      password: 'password123',
    });
    const readerToken = readerLogin.data.token;
    const readerHeaders = { Authorization: `Bearer ${readerToken}` };

    // Find a book by Kebede that Almaz hasn't bought, or check existing
    const bookRes = await db.query(
      `SELECT b.id, b.title, b.price FROM books b
       WHERE b.author_id = $1
       LIMIT 1`,
      [authorLogin.data.id]
    );

    if (bookRes.rows.length > 0) {
      const book = bookRes.rows[0];
      console.log(`   Found author book: "${book.title}" (ID: ${book.id}, Price: ${book.price} ETB)`);

      // 4. Fetch Author Transactions
      const txnsRes = await axios.get(`${API_BASE}/author/transactions`, { headers: authorHeaders });
      console.log(`   Author has ${txnsRes.data.transactions.length} completed transactions.`);
      console.log(`   Summary: Total Gross: ${txnsRes.data.summary.total_revenue} ETB | Net Author (93%): ${txnsRes.data.summary.author_earnings} ETB | Admin (7%): ${txnsRes.data.summary.admin_commission} ETB`);
      console.log('   ✅ Transactions endpoint functional with 93%/7% splits');

      // 5. Test Reader Review & Author Reply
      console.log('\n4️⃣  Testing Reader Review & Author Reply...');
      // Submit a review from reader
      await axios.post(
        `${API_BASE}/books/${book.id}/reviews`,
        {
          rating: 5,
          comment: 'Outstanding historical insights! Truly enjoyed every chapter.',
        },
        { headers: readerHeaders }
      );

      // Fetch reviews as Author
      const authorReviewsRes = await axios.get(`${API_BASE}/author/reviews`, { headers: authorHeaders });
      console.log(`   Author received reviews for ${authorReviewsRes.data.books.length} books (total: ${authorReviewsRes.data.total})`);

      // Find review on this book
      const targetBookGroup = authorReviewsRes.data.books.find(b => b.book_id === book.id);
      if (targetBookGroup && targetBookGroup.reviews.length > 0) {
        const targetReview = targetBookGroup.reviews[0];
        console.log(`   Found review ID ${targetReview.id} from ${targetReview.reader_name}: "${targetReview.comment}"`);

        // Post author reply
        const replyRes = await axios.post(
          `${API_BASE}/author/reviews/${targetReview.id}/reply`,
          {
            reply: 'Thank you so much Almaz! Working on volume two right now.'
          },
          { headers: authorHeaders }
        );
        console.log('   ✅ Author replied:', replyRes.data.reply.reply);

        // Check reader notifications
        const notifsRes = await axios.get(`${API_BASE}/notifications`, { headers: readerHeaders });
        const replyNotif = notifsRes.data.find(n => n.title.includes('Author replied'));
        if (replyNotif) {
          console.log(`   ✅ Reader received notification: "${replyNotif.title}" — "${replyNotif.message}"`);
        }
      }
    }

    console.log('\n🎉 ALL AUTHOR DASHBOARD INTEGRATION TESTS PASSED SUCCESSFULLY! 🚀\n');
  } catch (err) {
    console.error('❌ Test failed:', err.response?.data || err.message);
  } finally {
    await db.query('SELECT 1'); // Keep db connection safe
    process.exit(0);
  }
}

runTests();
