import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === "--apply"));
const apply = args.includes("--apply");
const migration = await readFile("db-migrations/20261219_promotion_name_localization_PROPOSED_PRODUCTION.sql", "utf8");
const testMigration = await readFile("db-migrations/20261219_promotion_name_localization_TEST.sql", "utf8");
const hash = value => createHash("sha256").update(value).digest("hex");
assert.equal(hash(migration), "54cdbf2c80501ae865bef73603b663deabd47500b2e244ccd1f38e90487abba1");
const statement = source => source.replace(/^--.*$/gm, "").trim();
assert.equal(statement(migration), statement(testMigration), "Production DDL must match the tested DDL");

const env = dotenv.config({ path: ".env.local", quiet: true }).parsed;
assert.equal(env?.DB_NAME, "TDK_POS_TEST");
assert.equal(env.DB_HOST, "192.168.0.83");
const db = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT ?? 3306), user: env.DB_USER,
  password: env.DB_PASSWORD, database: "TDK_POS", connectTimeout: 5000, dateStrings: true, supportBigNumbers: true, bigNumberStrings: true });
const rows = async (sql, params = []) => (await db.query(sql, params))[0];
const names = ["promotions", "promotion_versions", "promotion_events"];
const legacyFields = "promotion_id,name,menu_id,kind,revision,enabled,starts_at,ends_at,buy_quantity,reward_quantity,value,created_at,updated_at";
const tablesPredicate = "table_schema=DATABASE() AND table_name IN ('promotions','promotion_versions','promotion_events')";

async function schema() {
  const tables = await rows(`SELECT table_name,engine FROM information_schema.tables WHERE ${tablesPredicate} ORDER BY table_name`);
  assert.equal(tables.length, 3);
  assert.ok(tables.every(table => table.engine === "InnoDB"));
  const columns = await rows(`SELECT column_name,column_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='promotions' ORDER BY ordinal_position`);
  assert.equal(columns.find(row => row.column_name === "name")?.column_type, "varchar(150)");
  assert.equal(columns.find(row => row.column_name === "revision")?.column_type, "int(10) unsigned");
  const indexes = await rows(`SELECT table_name,index_name,column_name,seq_in_index,non_unique FROM information_schema.statistics WHERE ${tablesPredicate} ORDER BY table_name,index_name,seq_in_index`);
  const foreignKeys = await rows(`SELECT table_name,constraint_name,column_name,referenced_table_name,referenced_column_name FROM information_schema.key_column_usage WHERE ${tablesPredicate} AND referenced_table_name IS NOT NULL ORDER BY table_name,constraint_name,ordinal_position`);
  const checks = await rows("SELECT constraint_name,check_clause FROM information_schema.check_constraints WHERE constraint_schema=DATABASE() AND table_name='promotions' ORDER BY constraint_name");
  const translationColumns = columns.filter(row => ["name_translations_json", "name_translations_revision"].includes(row.column_name));
  const translationChecks = checks.filter(row => /name_translations_json/i.test(row.check_clause));
  return { tables, columns, indexes, foreignKeys, checks, translationColumns, translationChecks };
}

function verifyTranslationSchema(value) {
  const json = value.translationColumns.find(row => row.column_name === "name_translations_json");
  const revision = value.translationColumns.find(row => row.column_name === "name_translations_revision");
  assert.ok(json && json.column_type === "longtext" && json.is_nullable === "YES" && [null, "NULL"].includes(json.column_default));
  assert.ok(revision && revision.column_type === "int(10) unsigned" && revision.is_nullable === "NO" && revision.column_default === "0");
  assert.equal(value.translationChecks.length, 1);
  assert.match(value.translationChecks[0].check_clause, /^json_valid\(`?name_translations_json`?\)$/i);
}

async function snapshot(includeBackup = false) {
  await db.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
  try {
    const data = {
      promotions: await rows(`SELECT ${legacyFields} FROM promotions ORDER BY promotion_id`),
      promotion_versions: await rows("SELECT * FROM promotion_versions ORDER BY promotion_id,revision"),
      promotion_events: await rows("SELECT * FROM promotion_events ORDER BY event_id"),
    };
    const summary = Object.fromEntries(names.map(name => [name, { count: data[name].length, sha256: hash(JSON.stringify(data[name])) }]));
    const definitions = {};
    if (includeBackup) for (const name of names) definitions[name] = (await rows(`SHOW CREATE TABLE ${name}`))[0]["Create Table"];
    await db.commit();
    return { summary, ...(includeBackup ? { data, definitions } : {}) };
  } catch (error) { await db.rollback(); throw error; }
}

try {
  const [identity] = await rows("SELECT DATABASE() AS db,VERSION() AS version");
  assert.equal(identity.db, "TDK_POS");
  assert.match(identity.version, /^10\.11\.18-MariaDB/, "Production version must match the verified TEST version");
  await db.query("SET SESSION lock_wait_timeout=5");
  await db.query("SET SESSION innodb_lock_wait_timeout=5");
  await db.query("SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ");
  const beforeSchema = await schema();
  const alreadyApplied = beforeSchema.translationColumns.length === 2;
  if (alreadyApplied) verifyTranslationSchema(beforeSchema);
  else {
    assert.equal(beforeSchema.translationColumns.length, 0, "Partial migration requires inspection");
    assert.equal(beforeSchema.translationChecks.length, 0);
  }
  const before = await snapshot(apply && !alreadyApplied);
  console.log(JSON.stringify({ stage: "preflight", ...identity, alreadyApplied, translationColumns: beforeSchema.translationColumns,
    existing: before.summary, sqlSha256: hash(migration) }));
  if (!apply || alreadyApplied) {
    console.log(alreadyApplied ? "Verified: both production columns and JSON check already exist" : "READ-ONLY PREFLIGHT PASS");
  } else {
    const directory = resolve(".codex-backups", "promotion-name-production");
    await mkdir(directory, { recursive: true });
    const backupPath = resolve(directory, `before-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    const backup = JSON.stringify({ database: identity.db, version: identity.version, schema: beforeSchema, ...before }, null, 2);
    await writeFile(backupPath, backup, { flag: "wx", mode: 0o600 });
    const verified = await readFile(backupPath, "utf8");
    assert.equal(hash(verified), hash(backup));
    const decoded = JSON.parse(verified);
    for (const name of names) {
      assert.match(decoded.definitions[name], new RegExp(`CREATE TABLE \\x60${name}\\x60`, "i"));
      assert.deepEqual({ count: decoded.data[name].length, sha256: hash(JSON.stringify(decoded.data[name])) }, before.summary[name]);
    }
    console.log(JSON.stringify({ stage: "backup", file: backupPath, sha256: hash(verified), validated: true }));
    // Re-check the exact backup baseline without holding maintenance locks.
    assert.deepEqual((await snapshot()).summary, before.summary, "Production data changed during backup; stop before DDL");
    await db.query(statement(migration));
    console.log(JSON.stringify({ stage: "ddl", status: "executed" }));
    const afterSchema = await schema();
    verifyTranslationSchema(afterSchema);
    assert.deepEqual(afterSchema.columns.filter(row => !row.column_name.startsWith("name_translations_")), beforeSchema.columns);
    assert.deepEqual(afterSchema.indexes, beforeSchema.indexes);
    assert.deepEqual(afterSchema.foreignKeys, beforeSchema.foreignKeys);
    assert.deepEqual(afterSchema.checks.filter(row => !/name_translations_json/i.test(row.check_clause)), beforeSchema.checks);
    const [defaults] = await rows("SELECT COUNT(*) AS total,COALESCE(SUM(name_translations_json IS NULL AND name_translations_revision=0),0) AS defaultCount FROM promotions");
    assert.equal(Number(defaults.total), Number(defaults.defaultCount));
    const after = await snapshot();
    assert.deepEqual(after.summary, before.summary, "Existing data changed; inspect concurrent activity and do not retry DDL");
    console.log(JSON.stringify({ stage: "postflight", columns: afterSchema.translationColumns, checks: afterSchema.translationChecks,
      existing: after.summary, defaults, indexesPreserved: true, foreignKeysPreserved: true, status: "pass" }));
  }
} catch (error) {
  console.error(JSON.stringify({ status: "failed", code: error?.code ?? "unknown", message: error instanceof Error ? error.message.split("\n")[0] : "Unknown error" }));
  process.exitCode = 1;
} finally { await db.end(); }
