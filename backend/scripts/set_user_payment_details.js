const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const db = require('../config/db');

async function setDetails() {
  const cbeAccount = '1000528841817';
  const telebirrPhone = '0960595758';

  const userIds = [1, 6, 7, 8, 9];

  for (const uid of userIds) {
    await db.query(
      `INSERT INTO author_payment_settings (user_id, cbe_account, telebirr_phone, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         cbe_account = EXCLUDED.cbe_account,
         telebirr_phone = EXCLUDED.telebirr_phone,
         updated_at = NOW()`,
      [uid, cbeAccount, telebirrPhone]
    );
  }

  const { rows } = await db.query(
    `SELECT a.user_id, u.username, u.email, a.cbe_account, a.telebirr_phone, a.updated_at
     FROM author_payment_settings a
     JOIN users u ON a.user_id = u.id`
  );

  console.log('✅ Updated author payment settings for all accounts:');
  console.table(rows);
  process.exit(0);
}

setDetails().catch(err => {
  console.error(err);
  process.exit(1);
});
