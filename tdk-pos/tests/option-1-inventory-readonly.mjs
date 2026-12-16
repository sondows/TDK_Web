import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Only the test database is permitted");
const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  await connection.query("SET TRANSACTION READ ONLY");
  await connection.beginTransaction();
  const [[identity]] = await connection.query("SELECT DATABASE() AS name, VERSION() AS version");
  assert.equal(identity.name, "TDK_POS_TEST");
  const [[groups]] = await connection.query(`SELECT COUNT(*) AS total,
    SUM(LEFT(pos_name, CHAR_LENGTH('__TDKON_QR_ADDON__:')) = '__TDKON_QR_ADDON__:') AS addon_groups FROM modifier_groups`);
  const [[links]] = await connection.query(`SELECT COUNT(*) AS total,
    SUM(pos_choice_default_option_id IS NOT NULL) AS explicit_defaults FROM menu_modifier_groups`);
  const [[shared]] = await connection.query(`SELECT COUNT(*) AS total FROM
    (SELECT modifier_group_id FROM menu_modifier_groups GROUP BY modifier_group_id HAVING COUNT(*) > 1) AS shared_groups`);
  const [[options]] = await connection.query(`SELECT COUNT(*) AS total,
    SUM(qr_description <> '') AS with_qr_description FROM modifier_options`);
  const [[translations]] = await connection.query(`SELECT COUNT(*) AS total FROM menu_localization_entries
    WHERE modifier_group_id IS NOT NULL OR modifier_option_id IS NOT NULL`);
  const [[pending]] = await connection.query("SELECT COUNT(*) AS total FROM qr_orders WHERE status = 'PENDING'");
  await connection.rollback();
  console.log(JSON.stringify({ database: identity.name, version: identity.version, mode: "READ_ONLY", groups, links, shared, options, translations, pending }));
} finally {
  await connection.end();
}
