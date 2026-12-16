import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Only TEST may be modified");
const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const additions = [
  { table: "modifier_options", name: "kitchen_description", type: "varchar(300)", sql: "ALTER TABLE modifier_options ADD COLUMN kitchen_description VARCHAR(300) NULL, ALGORITHM=INSTANT, LOCK=NONE" },
  { table: "qr_order_item_options", name: "option_snapshot_json", type: "text", sql: "ALTER TABLE qr_order_item_options ADD COLUMN option_snapshot_json TEXT NULL, ALGORITHM=INSTANT, LOCK=NONE" },
  { table: "order_item_options", name: "option_snapshot_json", type: "text", sql: "ALTER TABLE order_item_options ADD COLUMN option_snapshot_json TEXT NULL, ALGORITHM=INSTANT, LOCK=NONE" },
  { table: "qr_order_items", name: "option_snapshot_version", type: "tinyint(4)", sql: "ALTER TABLE qr_order_items ADD COLUMN option_snapshot_version TINYINT NULL, ALGORITHM=INSTANT, LOCK=NONE" },
  { table: "qr_wait_order_items", name: "option_snapshot_version", type: "tinyint(4)", sql: "ALTER TABLE qr_wait_order_items ADD COLUMN option_snapshot_version TINYINT NULL, ALGORITHM=INSTANT, LOCK=NONE" },
];
async function snapshot(table, excluded) {
  const [rows] = await connection.query(`SELECT * FROM \`${table}\``);
  const normalized = rows.map(row => {
    const copy = { ...row };
    for (const name of excluded) delete copy[name];
    return JSON.stringify(copy);
  }).sort();
  return { count: rows.length, hash: createHash("sha256").update(JSON.stringify(normalized)).digest("hex") };
}
try {
  const [[identity]] = await connection.query("SELECT DATABASE() AS name, VERSION() AS version");
  assert.equal(identity.name, "TDK_POS_TEST");
  const [columns] = await connection.execute("SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName,COLUMN_TYPE AS columnType,IS_NULLABLE AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('modifier_options','qr_order_item_options','order_item_options','qr_order_items','qr_wait_order_items')");
  for (const item of additions) {
    const found = columns.find(column => column.tableName === item.table && column.columnName === item.name);
    if (found) assert.ok(found.columnType.toLowerCase() === item.type && found.nullable === "YES", `Unexpected existing column ${item.table}.${item.name}`);
  }
  const before = Object.fromEntries(await Promise.all(additions.map(async item => [item.table, await snapshot(item.table, [item.name])])));
  await connection.query("SET SESSION lock_wait_timeout=5");
  for (const item of additions) {
    if (!columns.some(column => column.tableName === item.table && column.columnName === item.name)) await connection.query(item.sql);
  }
  const after = Object.fromEntries(await Promise.all(additions.map(async item => [item.table, await snapshot(item.table, [item.name])])));
  assert.deepEqual(after, before, "Existing data changed; investigate without restoring automatically");
  console.log(JSON.stringify({ database: identity.name, version: identity.version, algorithm: "INSTANT", lock: "NONE", protectedData: "MATCH", columns: additions.map(item => `${item.table}.${item.name}`) }));
} finally {
  await connection.end();
}
