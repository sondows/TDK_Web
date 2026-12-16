import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { randomUUID } from "node:crypto";

dotenv.config({ path: ".env.local", quiet: true });
if (process.env.DB_NAME !== "TDK_POS_TEST") throw new Error("Only TDK_POS_TEST is permitted");
const config = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 };
const sql = await readFile("db-migrations/20261216_webtoons_TEST.sql", "utf8");
const connection = await mysql.createConnection(config);
try {
  const [[db]] = await connection.query("SELECT DATABASE() AS name");
  assert.equal(db.name, "TDK_POS_TEST");
  for (const statement of sql.split(";").map(part => part.trim()).filter(Boolean)) await connection.query(statement);
  const [[defaults]] = await connection.query("SELECT list_title_ko,columns,revision FROM webtoon_display_settings WHERE setting_id=1");
  assert.equal(defaults.list_title_ko, "웹툰 이야기"); assert.equal(Number(defaults.columns), 1); assert.equal(Number(defaults.revision), 0);
  const id = randomUUID(); const slug = `webtoon-test-${id.slice(0, 8)}`;
  await connection.beginTransaction();
  try {
    const [created] = await connection.execute("INSERT INTO webtoons (slug,title_ko,content_json,translations_json,qr_enabled,public_enabled) VALUES (?,?, '[]','{}',0,0)", [slug, "TEST 웹툰"]);
    const webtoonId = created.insertId;
    await connection.execute("INSERT INTO webtoon_assets (asset_id,webtoon_id,width,height,byte_size) VALUES (?,?,100,160,24)", [id, webtoonId]);
    const [[roundTrip]] = await connection.execute("SELECT w.slug,w.qr_enabled,w.public_enabled,a.asset_id,a.width,a.height FROM webtoons w JOIN webtoon_assets a ON a.webtoon_id=w.webtoon_id WHERE w.webtoon_id=?", [webtoonId]);
    assert.equal(roundTrip.slug, slug); assert.equal(Number(roundTrip.qr_enabled), 0); assert.equal(Number(roundTrip.public_enabled), 0); assert.equal(roundTrip.asset_id, id);
    await connection.rollback();
  } catch (error) { await connection.rollback(); throw error; }
  console.log("WEBTOON TEST migration and transactional round-trip passed (TDK_POS_TEST).");
} finally { await connection.end(); }
