import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  assert.equal((await db.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  const [rows] = await db.query("SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN ('api_openai_v1_meta','api_openai_v1_connection','ai_assistant_v1_orderModel','ai_assistant_v1_translationModel')");
  const values = new Map(rows.map(row => [row.setting_key, JSON.parse(row.setting_value)]));
  const meta = values.get("api_openai_v1_meta"), connection = values.get("api_openai_v1_connection");
  console.log(JSON.stringify({ keyConfigured: Number(meta?.parts) > 0, keyEnabled: meta?.enabled === true,
    connectionStatus: connection?.generation === meta?.keyGeneration && typeof connection?.status === "string" ? connection.status : "UNCONFIRMED",
    orderModelSelected: Boolean(values.get("ai_assistant_v1_orderModel")), translationModelSelected: Boolean(values.get("ai_assistant_v1_translationModel")) }));
} finally { await db.end(); }
