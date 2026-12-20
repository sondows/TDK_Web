import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const env = dotenv.config({ path: ".env.local", quiet: true }).parsed;
assert.equal(env?.DB_NAME, "TDK_POS_TEST");
for (const database of ["TDK_POS_TEST", "TDK_POS"]) {
  const connection = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT ?? 3306), user: env.DB_USER,
    password: env.DB_PASSWORD, database, connectTimeout: 5000 });
  try {
    await connection.query("SET SESSION TRANSACTION READ ONLY");
    await connection.query("START TRANSACTION READ ONLY");
    const [[identity]] = await connection.query("SELECT DATABASE() AS name");
    assert.equal(identity.name, database);
    const [columns] = await connection.query("SELECT table_name,column_name,column_type,is_nullable FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name IN ('qr_content_items','qr_notices','webtoons') AND column_name IN ('content_item_id','notice_id','webtoon_id','screen_code','position_code','content_type','sort_order','is_active') ORDER BY table_name,ordinal_position");
    const [indexes] = await connection.query("SELECT index_name,column_name,seq_in_index FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='qr_content_items' ORDER BY index_name,seq_in_index");
    const [fks] = await connection.query("SELECT constraint_name,column_name,referenced_table_name FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND table_name='qr_content_items' AND referenced_table_name IS NOT NULL ORDER BY constraint_name");
    const [[counts]] = await connection.query("SELECT (SELECT COUNT(*) FROM qr_content_items) AS items, (SELECT COUNT(*) FROM qr_notices) AS notices, (SELECT COUNT(*) FROM webtoons) AS webtoons");
    const [areas] = await connection.query("SELECT screen_code,position_code,content_type,COUNT(*) AS count FROM qr_content_items GROUP BY screen_code,position_code,content_type ORDER BY screen_code,position_code,content_type");
    let joinResult = "ok";
    try { await connection.query("SELECT i.notice_id FROM qr_content_items i LEFT JOIN qr_notices n ON i.notice_id=n.notice_id LIMIT 0"); }
    catch (error) { joinResult = error.code ?? "unknown"; }
    console.log(JSON.stringify({ database, columns, indexes, fks, counts, areas, joinResult }));
    await connection.rollback();
  } finally { await connection.end(); }
}
