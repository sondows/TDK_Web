import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS", connectTimeout: 5000 });
try {
  const [[identity]] = await db.query("SELECT DATABASE() AS name, VERSION() AS version");
  assert.equal(identity.name, "TDK_POS");
  const [tables] = await db.query("SELECT table_name,engine,table_collation FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('qr_content_items','qr_notices') ORDER BY table_name");
  const [columns] = await db.query("SELECT table_name,column_name,column_type,is_nullable FROM information_schema.columns WHERE table_schema=DATABASE() AND ((table_name='qr_content_items' AND column_name IN ('content_type','notice_id')) OR (table_name='qr_notices' AND column_name='notice_id')) ORDER BY table_name,column_name");
  const [indexes] = await db.query("SELECT index_name,column_name,seq_in_index FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='qr_content_items' ORDER BY index_name,seq_in_index");
  const [fks] = await db.query("SELECT constraint_name,column_name,referenced_table_name,referenced_column_name FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND table_name='qr_content_items' AND referenced_table_name IS NOT NULL ORDER BY constraint_name");
  const [checks] = await db.query("SELECT constraint_name,check_clause FROM information_schema.check_constraints WHERE constraint_schema=DATABASE() AND constraint_name LIKE 'ck_qr_content_items_%' ORDER BY constraint_name");
  const [[counts]] = await db.query("SELECT (SELECT COUNT(*) FROM qr_content_items) AS items, (SELECT COUNT(*) FROM qr_notices) AS notices");
  console.log(JSON.stringify({ version: identity.version, tables, columns, indexes, fks, checks, counts }, null, 2));
} finally { await db.end(); }
