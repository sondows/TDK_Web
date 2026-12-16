import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
const config = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, connectTimeout: 5000 };
const test = await mysql.createConnection({ ...config, database: "TDK_POS_TEST" });
const prod = await mysql.createConnection({ ...config, database: "TDK_POS" });
const targets = [
  { name: "management_name", type: "varchar(150)", ddl: "ALTER TABLE modifier_groups ADD COLUMN management_name VARCHAR(150) NULL, ALGORITHM=INSTANT, LOCK=NONE" },
  { name: "default_option_id", type: "bigint(20) unsigned", ddl: "ALTER TABLE modifier_groups ADD COLUMN default_option_id BIGINT UNSIGNED NULL, ALGORITHM=INSTANT, LOCK=NONE" },
];
const columns = async connection => (await connection.execute("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,COLUMN_KEY,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='modifier_groups' ORDER BY ORDINAL_POSITION"))[0];
const digest = rows => createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex");
try {
  const [[testIdentity]] = await test.query("SELECT DATABASE() AS name,@@hostname AS hostname,VERSION() AS version");
  const [[prodIdentity]] = await prod.query("SELECT DATABASE() AS name,@@hostname AS hostname,VERSION() AS version");
  assert.equal(testIdentity.name, "TDK_POS_TEST"); assert.equal(prodIdentity.name, "TDK_POS");
  assert.equal(testIdentity.hostname, prodIdentity.hostname); assert.equal(testIdentity.version, prodIdentity.version); assert.match(prodIdentity.version, /MariaDB/i);
  const [[engine]] = await prod.query("SELECT ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='modifier_groups'"); assert.equal(engine.engine, "InnoDB");
  const testColumns = await columns(test), prodColumns = await columns(prod), names = new Set(targets.map(item => item.name));
  assert.deepEqual(prodColumns.filter(row => !names.has(row.COLUMN_NAME)), testColumns.filter(row => !names.has(row.COLUMN_NAME)), "Existing column definitions differ");
  for (const target of targets) {
    const expected = testColumns.find(row => row.COLUMN_NAME === target.name), existing = prodColumns.find(row => row.COLUMN_NAME === target.name);
    assert.ok(expected && expected.COLUMN_TYPE.toLowerCase() === target.type && expected.IS_NULLABLE === "YES" && expected.COLUMN_DEFAULT === "NULL", `Unexpected TEST definition: ${target.name}`);
    if (existing) assert.deepEqual(existing, expected);
  }
  const original = prodColumns.filter(row => !names.has(row.COLUMN_NAME)).map(row => `\`${row.COLUMN_NAME}\``).join(",");
  const query = `SELECT ${original} FROM modifier_groups`;
  const [before] = await prod.query(query); const beforeHash = digest(before);
  if (process.argv.includes("--apply")) {
    await prod.query("SET SESSION lock_wait_timeout=5");
    for (const target of targets) if (!prodColumns.some(row => row.COLUMN_NAME === target.name)) await prod.query(target.ddl);
    assert.deepEqual(await columns(prod), testColumns);
    const [after] = await prod.query(query); assert.equal(after.length, before.length); assert.equal(digest(after), beforeHash, "Existing data changed");
    for (const target of targets) if (!prodColumns.some(row => row.COLUMN_NAME === target.name)) {
      const [[row]] = await prod.query(`SELECT COUNT(*) AS n FROM modifier_groups WHERE \`${target.name}\` IS NOT NULL`); assert.equal(Number(row.n), 0);
    }
  }
  console.log(JSON.stringify({ mode: process.argv.includes("--apply") ? "APPLIED" : "PREFLIGHT", databases: [testIdentity.name,prodIdentity.name], version: prodIdentity.version, engine: engine.engine,
    count: before.length, targets: targets.map(target => ({ name: target.name, already: prodColumns.some(row => row.COLUMN_NAME === target.name) })), protectedData: process.argv.includes("--apply") ? "MATCH" : "BASELINED" }));
} finally { await Promise.all([test.end(),prod.end()]); }
