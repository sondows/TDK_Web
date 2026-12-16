import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
const config = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, connectTimeout: 5000 };
const testDb = await mysql.createConnection({ ...config, database: "TDK_POS_TEST" });
const prodDb = await mysql.createConnection({ ...config, database: "TDK_POS" });
const targets = [
  { table: "modifier_options", column: "kitchen_description", type: "varchar(300)", ddl: "ALTER TABLE modifier_options ADD COLUMN kitchen_description VARCHAR(300) NULL, ALGORITHM=INSTANT, LOCK=NONE" },
  { table: "qr_order_item_options", column: "option_snapshot_json", type: "text", ddl: "ALTER TABLE qr_order_item_options ADD COLUMN option_snapshot_json TEXT NULL, ALGORITHM=INSTANT, LOCK=NONE" },
  { table: "order_item_options", column: "option_snapshot_json", type: "text", ddl: "ALTER TABLE order_item_options ADD COLUMN option_snapshot_json TEXT NULL, ALGORITHM=INSTANT, LOCK=NONE" },
];
const columns = async (connection, table) => (await connection.execute(`SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,COLUMN_KEY,COLLATION_NAME
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION`, [table]))[0];
const digest = rows => createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex");
try {
  const [[testIdentity]] = await testDb.query("SELECT DATABASE() AS name,@@hostname AS hostname,VERSION() AS version");
  const [[prodIdentity]] = await prodDb.query("SELECT DATABASE() AS name,@@hostname AS hostname,VERSION() AS version");
  assert.equal(testIdentity.name, "TDK_POS_TEST"); assert.equal(prodIdentity.name, "TDK_POS");
  assert.equal(testIdentity.hostname, prodIdentity.hostname); assert.equal(testIdentity.version, prodIdentity.version);
  assert.match(prodIdentity.version, /MariaDB/i);
  const before = [], originalQueries = [];
  for (const target of targets) {
    const testColumns = await columns(testDb, target.table), prodColumns = await columns(prodDb, target.table);
    const testAdded = testColumns.find(row => row.COLUMN_NAME === target.column);
    assert.ok(testAdded && testAdded.COLUMN_TYPE.toLowerCase() === target.type && testAdded.IS_NULLABLE === "YES" && testAdded.COLUMN_DEFAULT === "NULL", `Unexpected TEST column: ${target.table}.${target.column}`);
    assert.deepEqual(prodColumns.filter(row => row.COLUMN_NAME !== target.column), testColumns.filter(row => row.COLUMN_NAME !== target.column), `Pre-existing schema differs: ${target.table}`);
    const existing = prodColumns.find(row => row.COLUMN_NAME === target.column);
    if (existing) assert.deepEqual(existing, testAdded);
    const [[engine]] = await prodDb.execute("SELECT ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?", [target.table]);
    assert.equal(engine.engine, "InnoDB");
    const original = prodColumns.filter(row => row.COLUMN_NAME !== target.column).map(row => `\`${row.COLUMN_NAME}\``).join(",");
    const query = `SELECT ${original} FROM \`${target.table}\``;
    const [rows] = await prodDb.query(query);
    before.push({ table: target.table, count: rows.length, hash: digest(rows), already: Boolean(existing) });
    originalQueries.push(query);
  }
  if (process.argv.includes("--apply")) {
    await prodDb.query("SET SESSION lock_wait_timeout=5");
    for (const [index, target] of targets.entries()) if (!before[index].already) await prodDb.query(target.ddl);
    for (const [index, target] of targets.entries()) {
      assert.deepEqual(await columns(prodDb, target.table), await columns(testDb, target.table));
      const [rows] = await prodDb.query(originalQueries[index]);
      assert.equal(rows.length, before[index].count); assert.equal(digest(rows), before[index].hash, `Existing data changed: ${target.table}`);
      const [[newValues]] = await prodDb.query(`SELECT COUNT(*) AS n FROM \`${target.table}\` WHERE \`${target.column}\` IS NOT NULL`);
      if (!before[index].already) assert.equal(Number(newValues.n), 0);
    }
  }
  console.log(JSON.stringify({ mode: process.argv.includes("--apply") ? "APPLIED" : "PREFLIGHT", databases: [testIdentity.name,prodIdentity.name],
    version: prodIdentity.version, engine: "InnoDB", targets: before.map(row => ({ table: row.table, count: row.count, already: row.already })), protectedData: process.argv.includes("--apply") ? "MATCH" : "BASELINED" }));
} finally { await Promise.all([testDb.end(), prodDb.end()]); }
