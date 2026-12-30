const db = require('../config/db');

async function migrate() {
  try {
    console.log('Starting Copyright and EIPA database migration...');

    await db.query(`
      ALTER TABLE books
      ADD COLUMN IF NOT EXISTS copyright_status VARCHAR(30) DEFAULT 'APPROVED',
      ADD COLUMN IF NOT EXISTS copyright_score DECIMAL(5, 2) DEFAULT 0.00,
      ADD COLUMN IF NOT EXISTS copyright_details JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS content_hash VARCHAR(64),
      ADD COLUMN IF NOT EXISTS eipa_reg_number VARCHAR(100),
      ADD COLUMN IF NOT EXISTS eipa_status VARCHAR(30) DEFAULT 'EIPA_PENDING',
      ADD COLUMN IF NOT EXISTS eipa_doc_url VARCHAR(255);
    `);

    // Backfill existing books so they have valid EIPA and copyright statuses
    await db.query(`
      UPDATE books 
      SET 
        copyright_status = COALESCE(copyright_status, 'APPROVED'),
        copyright_score = COALESCE(copyright_score, 0.00),
        eipa_doc_url = COALESCE(eipa_doc_url, patent_url),
        eipa_status = CASE 
          WHEN patent_url IS NOT NULL AND patent_url != '' THEN 'EIPA_VERIFIED' 
          ELSE 'EIPA_PENDING' 
        END,
        eipa_reg_number = COALESCE(eipa_reg_number, 'EIPA/CR/2026/' || LPAD(id::text, 5, '0'))
      WHERE eipa_reg_number IS NULL OR copyright_status IS NULL;
    `);

    console.log('✅ Migration completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  }
}

migrate();
