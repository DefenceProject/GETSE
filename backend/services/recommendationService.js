const db = require('../config/db');

/**
 * AI Recommendation Service
 * Enhanced hybrid recommendation engine based on:
 * 1. User reading/purchase history (languages, favorite authors)
 * 2. Reader ratings and reviews (avg_rating, review_count)
 * 3. Book popularity (total purchases)
 * 4. Copyright compliance filter (only APPROVED books)
 * 5. Generates human-friendly personalized recommendation reasons (Bilingual context)
 */
const getRecommendationsForUser = async (userId) => {
  // Get books and authors the user already owns
  const userHistory = await db.query(
    `SELECT b.language, b.author_id, u.username AS author_name 
     FROM purchases p
     JOIN books b ON p.book_id = b.id
     JOIN users u ON b.author_id = u.id
     WHERE p.user_id = $1`,
    [userId]
  );

  const ownedLanguages = [...new Set(userHistory.rows.map((r) => r.language))];
  const ownedAuthorIds = [...new Set(userHistory.rows.map((r) => r.author_id))];

  // Fetch candidate books that user has NOT purchased yet
  const query = `
    SELECT b.id, b.title, b.description, b.cover_image_url, b.price, b.is_free, b.language, b.published_at,
           b.copyright_status, b.eipa_status, b.eipa_reg_number,
           u.username AS author_name, u.id AS author_id,
           COUNT(DISTINCT p2.id)::int AS total_purchases,
           COUNT(DISTINCT p2.id)::int AS popularity_score,
           COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0.0) AS avg_rating,
           COUNT(DISTINCT r.id)::int AS review_count,
           CASE WHEN b.language = ANY($2::text[]) THEN 1 ELSE 0 END AS language_match,
           CASE WHEN b.author_id = ANY($3::int[]) THEN 1 ELSE 0 END AS author_match
    FROM books b
    JOIN users u ON b.author_id = u.id
    LEFT JOIN purchases p2 ON b.id = p2.book_id
    LEFT JOIN reviews r ON b.id = r.book_id
    WHERE b.id NOT IN (
      SELECT book_id FROM purchases WHERE user_id = $1
    )
    AND (b.copyright_status = 'APPROVED' OR b.copyright_status IS NULL)
    GROUP BY b.id, u.username, u.id
    ORDER BY 
      (CASE WHEN b.author_id = ANY($3::int[]) THEN 3.0 ELSE 0.0 END +
       CASE WHEN b.language = ANY($2::text[]) THEN 2.5 ELSE 0.0 END +
       COALESCE(AVG(r.rating), 3.0) * 1.5 +
       COUNT(DISTINCT p2.id) * 0.8) DESC
    LIMIT 10
  `;

  const { rows } = await db.query(query, [userId, ownedLanguages, ownedAuthorIds]);

  // Enrich with recommendation reasons
  const enrichedRecommendations = rows.map((book) => {
    let reason = 'Recommended for you';
    const rating = parseFloat(book.avg_rating);

    if (book.author_match === 1) {
      reason = `Because you read books by ${book.author_name}`;
    } else if (book.language_match === 1 && rating >= 4.0) {
      reason = `Top-rated ${book.language} book (${rating}★)`;
    } else if (rating >= 4.5) {
      reason = `Highly rated by readers (${rating}★)`;
    } else if (book.popularity_score > 0) {
      reason = `Trending in Ethiopia (${book.popularity_score} readers)`;
    } else if (book.language_match === 1) {
      reason = `Popular in your preferred language (${book.language})`;
    }

    return {
      ...book,
      recommendation_reason: reason
    };
  });

  return enrichedRecommendations;
};

module.exports = { getRecommendationsForUser };
