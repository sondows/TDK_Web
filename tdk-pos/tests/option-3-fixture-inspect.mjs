import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  const [[identity]] = await db.query("SELECT DATABASE() AS name"); assert.equal(identity.name, "TDK_POS_TEST");
  const [menus] = await db.query("SELECT menu_id AS id,menu_code AS tag FROM menus WHERE LEFT(menu_code,4)='OPH_'");
  const [staff] = await db.query("SELECT staff_id AS id,staff_code AS tag FROM staff WHERE LEFT(staff_code,4)='OPH_'");
  console.log(JSON.stringify({ database: identity.name, menus, staff }));
} finally { await db.end(); }
