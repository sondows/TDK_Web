import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', quiet: true });
if (process.env.DB_NAME !== 'TDK_POS_TEST') throw new Error('Only TEST is permitted');
const { pool } = await import('../src/db/index.ts');
try {
  const [[database]] = await pool.query('SELECT DATABASE() AS name');
  if (database.name !== 'TDK_POS_TEST') throw new Error('Unexpected database');
  const { getWebtoonImageAsset } = await import('../src/lib/webtoons.ts');
  console.log(await getWebtoonImageAsset('01467451-6f79-4cf8-a8bb-55ff723ddd2b'));
} finally { await pool.end(); }
