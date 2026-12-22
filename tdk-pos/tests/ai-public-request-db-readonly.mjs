import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const tables = ["menus", "menu_categories", "ai_knowledge_entries", "ai_assistant_policy", "system_settings", "audit_logs", "ai_usage_requests"];
async function snapshot() { const result = {}; for (const table of tables) { const [rows] = await direct.query(`SELECT * FROM \`${table}\``); result[table] = createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex"); } return result; }
let pool;
try {
  assert.equal((await direct.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  const before = await snapshot();
  const { pool: appPool } = await import("../src/db/index.ts"); pool = appPool;
  assert.equal((await pool.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  const { preparePublicAiRequest } = await import("../src/lib/ai-public-request.ts");
  const request = await preparePublicAiRequest({ question: "테스트 질문", language: "ko" });
  const data = JSON.parse(request.input);
  assert.deepEqual(Object.keys(data).sort(), ["publicKnowledgeData", "publicMenuData", "question"]);
  for (const menu of data.publicMenuData) assert.deepEqual(Object.keys(menu).sort(), ["description", "detail", "name", "origin", "price"]);
  for (const item of data.publicKnowledgeData) assert.deepEqual(Object.keys(item).sort(), ["content", "kind", "title"]);
  assert.equal(data.question, "테스트 질문"); assert.deepEqual(await snapshot(), before);
  console.log(JSON.stringify({ requestUtf8Bytes: Buffer.byteLength(JSON.stringify(request), "utf8"), menus: data.publicMenuData.length, knowledge: data.publicKnowledgeData.length }));
  console.log("PASS TEST DB read-only public projection; protected table hashes unchanged; no provider call");
} finally { if (pool) await pool.end(); await direct.end(); }
