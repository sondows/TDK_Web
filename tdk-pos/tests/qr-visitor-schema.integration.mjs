import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", multipleStatements: true });
try {
  assert.equal((await db.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
  await db.query("SET SESSION sql_mode='STRICT_ALL_TABLES'");
  const tables = ["qr_orders", "table_sessions"];
  const originalColumns = {};
  const fingerprint = async (table, columns) => {
    const [rows] = await db.query(`SELECT ${columns.map(c => `\`${c}\``).join(",")} FROM \`${table}\` ORDER BY 1`);
    return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
  };
  const before = {};
  for (const table of tables) {
    const [columns] = await db.query(`SHOW COLUMNS FROM \`${table}\``);
    originalColumns[table] = columns.map(column => column.Field).filter(column => !["visitor_adult_count", "visitor_child_count", "people_count_source"].includes(column));
    before[table] = await fingerprint(table, originalColumns[table]);
    console.log("BEFORE", table, columns.length, "columns");
  }
  if (process.argv.includes("--apply")) {
    const migration = await readFile("db-migrations/20261206_qr_visitor_counts_test.sql", "utf8");
    await db.query(migration);
    await db.query(migration);
  }
  for (const table of tables) {
    assert.equal(await fingerprint(table, originalColumns[table]), before[table]);
    const [columns] = await db.query(`SHOW COLUMNS FROM \`${table}\``);
    console.log("AFTER", table, JSON.stringify(columns.filter(c => ["visitor_adult_count", "visitor_child_count", "people_count_source"].includes(c.Field))));
  }
  const [existing] = await db.query("SELECT COUNT(*) n FROM qr_orders WHERE visitor_adult_count IS NOT NULL OR visitor_child_count IS NOT NULL");
  assert.equal(Number(existing[0].n), 0, "Existing QR orders must remain unspecified");
  const [sessions] = await db.query("SELECT qr_session_id FROM qr_sessions LIMIT 1");
  assert.ok(sessions.length, "A pre-existing QR session is needed for a rolled-back test");
  await db.beginTransaction();
  try {
    for (const pair of [[null, null], [2, 0], [2, 1], [3, 2], [0, 2]]) {
      const [insert] = await db.execute("INSERT INTO qr_orders(qr_session_id,visitor_adult_count,visitor_child_count) VALUES(?,?,?)", [sessions[0].qr_session_id, ...pair]);
      const [rows] = await db.execute("SELECT visitor_adult_count a,visitor_child_count b FROM qr_orders WHERE qr_order_id=?", [insert.insertId]);
      assert.deepEqual([rows[0].a, rows[0].b], pair);
    }
    for (const pair of [[null, 1], [1, null], [-1, 0]]) {
      await assert.rejects(db.execute("INSERT INTO qr_orders(qr_session_id,visitor_adult_count,visitor_child_count) VALUES(?,?,?)", [sessions[0].qr_session_id, ...pair]));
    }
  } finally { await db.rollback(); }
  for (const table of tables) assert.equal(await fingerprint(table, originalColumns[table]), before[table]);
  console.log("PASS TEST schema, original rows preserved during validation, NULL/zero/pairs and rejection, rollback");
} finally { await db.end(); }
