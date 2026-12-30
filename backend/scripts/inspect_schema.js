const db = require('../config/db');

async function inspectSchema() {
  try {
    const tables = await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public'");
    console.log('Tables:', tables.rows.map(r => r.table_name));

    for (const t of tables.rows) {
      const cols = await db.query(
        "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = $1",
        [t.table_name]
      );
      console.log(`\nColumns for ${t.table_name}:`, cols.rows.map(c => `${c.column_name} (${c.data_type})`).join(', '));
    }
  } catch (err) {
    console.error(err);
  } finally {
    process.exit(0);
  }
}

inspectSchema();
