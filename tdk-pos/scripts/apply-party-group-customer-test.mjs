import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
try {
  const [[current]] = await connection.query("SELECT DATABASE() AS name");
  assert.equal(String(current.name).toUpperCase(), "TDK_POS_TEST");
  const readColumn = async () => (await connection.query(`SELECT DATA_TYPE, COLUMN_TYPE, IS_NULLABLE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='party_groups' AND COLUMN_NAME='party_customer_id'`))[0][0];
  if (!await readColumn()) await connection.query(await readFile("db-migrations/20261201_party_group_customer.sql", "utf8"));
  const column = await readColumn();
  assert.ok(column.COLUMN_TYPE.includes("unsigned") && column.DATA_TYPE === "bigint" && column.IS_NULLABLE === "YES");
  const [[fk]] = await connection.query(`SELECT DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='party_groups' AND CONSTRAINT_NAME='fk_party_groups_customer'
      AND REFERENCED_TABLE_NAME='customers'`);
  assert.equal(fk.DELETE_RULE, "SET NULL");
  console.log("TDK_POS_TEST party customer column and foreign key verified");
} finally {
  await connection.end();
}
