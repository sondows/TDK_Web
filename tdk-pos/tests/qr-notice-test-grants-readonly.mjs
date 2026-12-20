import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const env = dotenv.config({path: ".env.local", quiet: true}).parsed;
assert.equal(env?.DB_NAME, "TDK_POS_TEST");
const db = await mysql.createConnection({host: env.DB_HOST, port: Number(env.DB_PORT ?? 3306), user: env.DB_USER,
  password: env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000});
try {
  const [rows] = await db.query("SHOW GRANTS FOR CURRENT_USER");
  const grants = rows.map(row => String(Object.values(row)[0]));
  const parsed = grants.map(line => line.match(/^GRANT (.+?) ON (.+?) TO /i)).filter(Boolean).map(match => ({
    privileges: match[1].toUpperCase().split(/\s*,\s*/), scope: match[2].replace(/[\\`]/g, "").toUpperCase(),
  }));
  const has = (scope, privilege) => parsed.some(grant => grant.scope === scope &&
    grant.privileges.some(value => value === privilege || value === "ALL" || value === "ALL PRIVILEGES"));
  const createGlobal = has("*.*", "CREATE");
  const createTest = has("TDK_POS_TEST.*", "CREATE") || createGlobal;
  const dropTest = has("TDK_POS_TEST.*", "DROP") || has("*.*", "DROP");
  console.log(JSON.stringify({ database: "TDK_POS_TEST", createGlobal, createTest, dropTest }));
} finally { await db.end(); }
