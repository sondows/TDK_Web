import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import { readFile, writeFile } from 'node:fs/promises';
dotenv.config({ path: '.env.local', quiet: true });
assert.equal(process.env.DB_NAME, 'TDK_POS_TEST');
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: 'TDK_POS_TEST' });
try {
  const query = async (sql, args) => (await db.execute(sql, args))[0];
  assert.equal((await query('SELECT DATABASE() AS db'))[0].db, 'TDK_POS_TEST');
  const settings = await query("SELECT setting_key,setting_value FROM system_settings WHERE setting_key LIKE 'kds_%' ORDER BY setting_key");
  const tasks = await query("SELECT * FROM kds_tasks ORDER BY task_id");
  const sessions = await query("SELECT session_id,status FROM table_sessions ORDER BY session_id");
  const counts = await query("SELECT COALESCE(s.status,'NO_SESSION') AS sessionStatus,t.status,COUNT(*) AS n FROM kds_tasks t LEFT JOIN orders o ON o.order_id=t.order_id LEFT JOIN table_sessions s ON s.session_id=o.session_id WHERE t.status IN ('WAITING','COOKING') GROUP BY s.status,t.status ORDER BY s.status,t.status");
  const open = await query("SELECT s.session_id,s.table_id,t.status,COUNT(*) AS n FROM kds_tasks t JOIN orders o ON o.order_id=t.order_id JOIN table_sessions s ON s.session_id=o.session_id WHERE s.status='OPEN' AND t.status IN ('WAITING','COOKING') GROUP BY s.session_id,s.table_id,t.status ORDER BY s.session_id");
  const snapshot = JSON.parse(JSON.stringify({ settings, tasks, sessions }));
  const file = '.codex-backups/kds-stage1-audit-baseline.json';
  if (process.argv.includes('--before')) await writeFile(file, JSON.stringify(snapshot));
  else { assert.deepEqual(snapshot, JSON.parse(await readFile(file, 'utf8'))); console.log('PASS exact KDS task/session/settings baseline preserved'); }
  console.log(JSON.stringify({ counts, open }));
} finally { await db.end(); }
