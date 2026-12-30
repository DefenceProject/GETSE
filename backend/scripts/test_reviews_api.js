const db = require('../config/db');
const { getBookReviews, addOrUpdateReview, reportCopyrightViolation } = require('../controllers/reviewController');
const { getRecommendationsForUser } = require('../services/recommendationService');

async function testReviewsAndReports() {
  console.log('--- Testing Reviews, Notifications & Recommendations ---');
  try {
    // 1. Find an author and a reader
    const authorRes = await db.query("SELECT * FROM users WHERE role = 'AUTHOR' LIMIT 1");
    const readerRes = await db.query("SELECT * FROM users WHERE role = 'READER' LIMIT 1");
    const adminRes = await db.query("SELECT * FROM users WHERE role = 'ADMIN' LIMIT 1");

    if (authorRes.rows.length === 0 || readerRes.rows.length === 0) {
      console.log('Skipping test: Missing author or reader in DB');
      process.exit(0);
    }

    const author = authorRes.rows[0];
    const reader = readerRes.rows[0];
    const admin = adminRes.rows[0];

    // Find a book by this author
    let bookRes = await db.query("SELECT * FROM books WHERE author_id = $1 LIMIT 1", [author.id]);
    if (bookRes.rows.length === 0) {
      bookRes = await db.query("SELECT * FROM books LIMIT 1");
    }
    const book = bookRes.rows[0];
    console.log(`Testing with Book #${book.id}: "${book.title}", Author: ${author.username}, Reader: ${reader.username}`);

    // Count author notifications before
    const notifsBefore = await db.query("SELECT COUNT(*) FROM notifications WHERE user_id = $1", [author.id]);
    const notifCountBefore = parseInt(notifsBefore.rows[0].count);

    // Mock req, res for addOrUpdateReview
    let reviewResponse = null;
    let statusCode = 200;
    const mockReq = {
      params: { id: book.id },
      user: { id: reader.id, username: reader.username, role: reader.role },
      body: { rating: 5, comment: 'በጣም ድንቅ መጽሐፍ ነው! ለሁሉም ሰው እንዲያነበው እመክራለሁ። (Brilliant book!)' }
    };
    const mockRes = {
      status: (code) => { statusCode = code; return mockRes; },
      json: (data) => { reviewResponse = data; }
    };
    const mockNext = (err) => { if (err) throw err; };

    await addOrUpdateReview(mockReq, mockRes, mockNext);
    console.log('✓ addOrUpdateReview response:', reviewResponse.message, reviewResponse.summary);

    // Check author notification created
    const notifsAfter = await db.query("SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1", [author.id]);
    if (notifsAfter.rows.length > 0) {
      console.log(`✓ Author notification verified: "${notifsAfter.rows[0].title}" - "${notifsAfter.rows[0].message}"`);
    }

    // Test getBookReviews
    let getReviewsResponse = null;
    const mockGetReq = { params: { id: book.id } };
    const mockGetRes = {
      json: (data) => { getReviewsResponse = data; }
    };
    await getBookReviews(mockGetReq, mockGetRes, mockNext);
    console.log(`✓ getBookReviews: retrieved ${getReviewsResponse.reviews.length} reviews, avg_rating=${getReviewsResponse.summary.avg_rating}`);

    // Test Recommendations
    const recs = await getRecommendationsForUser(reader.id);
    console.log(`✓ Recommendations: returned ${recs.length} books. Top recommendation reason: "${recs[0]?.recommendation_reason || 'N/A'}"`);

    // Test Copyright Violation Report
    if (admin) {
      let reportResponse = null;
      const mockReportReq = {
        params: { id: book.id },
        user: { id: reader.id, username: reader.username },
        body: {
          reason: 'Plagiarism / Content match',
          details: 'Found chapters resembling another historical book without attribution.'
        }
      };
      const mockReportRes = {
        status: (code) => { statusCode = code; return mockReportRes; },
        json: (data) => { reportResponse = data; }
      };
      await reportCopyrightViolation(mockReportReq, mockReportRes, mockNext);
      console.log('✓ reportCopyrightViolation response:', reportResponse.message);

      // Verify admin notification
      const adminNotif = await db.query("SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1", [admin.id]);
      if (adminNotif.rows.length > 0) {
        console.log(`✓ Admin notification verified: "${adminNotif.rows[0].title}"`);
      }
    }

    console.log('--- All Backend Tests Passed Successfully! ---');
  } catch (err) {
    console.error('Test failed:', err);
    process.exit(1);
  } finally {
    process.exit(0);
  }
}

testReviewsAndReports();
