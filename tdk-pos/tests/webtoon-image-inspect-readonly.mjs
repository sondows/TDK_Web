import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import { stat } from 'node:fs/promises';
import path from 'node:path';
dotenv.config({ path: '.env.local', quiet: true });
if (process.env.DB_NAME !== 'TDK_POS_TEST') throw new Error('Only TDK_POS_TEST is permitted');
const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: 'TDK_POS_TEST', connectTimeout: 5000 });
try {
  const [[database]] = await connection.query('SELECT DATABASE() AS name');
  if (database.name !== 'TDK_POS_TEST') throw new Error('Unexpected database');
  const [rows] = await connection.query('SELECT w.webtoon_id,w.title_ko,w.qr_enabled,w.public_enabled,w.thumbnail_asset_id,w.content_json,a.asset_id,a.byte_size FROM webtoons w LEFT JOIN webtoon_assets a ON a.webtoon_id=w.webtoon_id ORDER BY w.webtoon_id,a.asset_id');
  const dir = process.env.WEBTOON_IMAGE_STORAGE_PATH || path.join(process.cwd(), '.pos-runtime', 'webtoons');
  console.log('Image storage directory:', dir);
  for (const row of rows) {
    const file = row.asset_id ? path.join(dir, `${row.asset_id}.webp`) : null;
    const info = file ? await stat(file).then(s => ({ exists: true, bytes: s.size })).catch(error => ({ exists: false, code: error.code })) : null;
    console.log(JSON.stringify({ id: row.webtoon_id, assetId: row.asset_id, byteSize: row.byte_size, file: info }));
  }
} finally { await connection.end(); }
