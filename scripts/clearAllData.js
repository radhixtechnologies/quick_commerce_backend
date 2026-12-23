const mysql = require('mysql2/promise');
require('dotenv').config();
const { clearMysqlTables } = require('../utils/clearAllData');

async function runClear() {
  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT) || 3306;
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';
  const database = process.env.DB_NAME || 'quick_commerce_db';

  console.log(`Connecting to MySQL ${host}:${port}/${database}...`);
  const conn = await mysql.createConnection({ host, port, user, password, database });
  try {
    const cleared = await clearMysqlTables((sql) => conn.query(sql));
    console.log(`Cleared ${cleared.length} tables (Admin/Super Admin users preserved):`);
    console.log(cleared.join(', '));
  } finally {
    await conn.end();
  }
}

runClear()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Failed to clear database:', err.message);
    process.exit(1);
  });
