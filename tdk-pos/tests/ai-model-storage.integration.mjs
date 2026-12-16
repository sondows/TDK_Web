import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { getTableConfig } from "drizzle-orm/mysql-core";
import { eq } from "drizzle-orm";
import { aiModels, aiModelPrices, aiModelDiscoveries, aiModelDiscoverySnapshots, aiModelSafetyPolicy } from "../src/db/schema.ts";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const config = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" };
const a = await mysql.createConnection(config), b = await mysql.createConnection(config);
const query = async (c, sql, values = []) => (await c.execute(sql, values))[0];
const suffix = randomBytes(12).toString("hex"), first = `test-ai2a2a-${suffix}`, second = `${first}-second`;
let committedFixture = false, committedPrice = null;
const tables = [aiModels, aiModelPrices, aiModelDiscoverySnapshots, aiModelDiscoveries, aiModelSafetyPolicy];
const normalize = type => type.toLowerCase().replace(/\s+character set ascii collate ascii_bin/, "")
  .replace(/\b(tinyint|int|bigint)\(\d+\)/g, "$1").replace(/\s+/g, " ").replace(/,\s+/g, ",");
const settingsHash = async () => createHash("sha256").update(JSON.stringify(await query(a,
  "SELECT setting_key,setting_value,updated_at,updated_by_staff_id FROM system_settings WHERE setting_key LIKE 'api_openai_v1_%' OR setting_key LIKE 'ai_assistant_v1_%' ORDER BY setting_key"))).digest("hex");
try {
  for (const c of [a, b]) assert.equal((await query(c, "SELECT DATABASE() AS db"))[0].db, "TDK_POS_TEST");
  const before = await settingsHash();
  for (const table of tables) {
    const cfg = getTableConfig(table), name = cfg.name;
    const columns = await query(a, "SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?", [name]);
    assert.equal(columns.length, cfg.columns.length, `${name}: column count`);
    for (const col of cfg.columns) {
      const row = columns.find(item => item.COLUMN_NAME === col.name);
      assert.ok(row, `${name}.${col.name}`);
      assert.equal(normalize(row.COLUMN_TYPE), normalize(col.getSQLType()), `${name}.${col.name} type`);
      assert.equal(row.IS_NULLABLE === "NO", col.notNull, `${name}.${col.name} nullable`);
      if (col.name === "model_id") { assert.equal(row.CHARACTER_SET_NAME, "ascii"); assert.equal(row.COLLATION_NAME, "ascii_bin"); }
      if (col.autoIncrement) assert.match(row.EXTRA, /auto_increment/i);
      if (typeof col.default === "number") assert.equal(Number(row.COLUMN_DEFAULT), col.default, `${name}.${col.name} default`);
      if (typeof col.default === "string") assert.equal(String(row.COLUMN_DEFAULT).replace(/^'|'$/g, ""), col.default, `${name}.${col.name} default`);
      if (col.default && typeof col.default === "object") assert.match(String(row.COLUMN_DEFAULT), /^current_timestamp\(\)$/i, `${name}.${col.name} default`);
      if (col.default === undefined && !col.autoIncrement) assert.ok(row.COLUMN_DEFAULT === null || row.COLUMN_DEFAULT === "NULL", `${name}.${col.name} default`);
    }
    const indexes = await query(a, "SELECT INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY INDEX_NAME,SEQ_IN_INDEX", [name]);
    const pk = cfg.primaryKeys.length ? cfg.primaryKeys[0].columns.map(col => col.name) : cfg.columns.filter(col => col.primary).map(col => col.name);
    assert.deepEqual(indexes.filter(row => row.INDEX_NAME === "PRIMARY").map(row => row.COLUMN_NAME), pk, `${name} primary key`);
    for (const index of cfg.indexes) {
      const actual = indexes.filter(row => row.INDEX_NAME === index.config.name);
      assert.deepEqual(actual.map(row => row.COLUMN_NAME), index.config.columns.map(col => col.name), `${name}.${index.config.name}`);
      assert.equal(actual[0].NON_UNIQUE === 0, index.config.unique, `${name}.${index.config.name} unique`);
    }
    const constraints = await query(a, "SELECT CONSTRAINT_NAME,CONSTRAINT_TYPE FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?", [name]);
    for (const fk of cfg.foreignKeys) {
      assert.ok(constraints.some(x => x.CONSTRAINT_NAME === fk.getName() && x.CONSTRAINT_TYPE === "FOREIGN KEY"), fk.getName());
      const actual = await query(a, "SELECT COLUMN_NAME,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_NAME=? ORDER BY ORDINAL_POSITION", [name, fk.getName()]);
      const expected = fk.reference();
      assert.deepEqual(actual.map(x => x.COLUMN_NAME), expected.columns.map(col => col.name));
      assert.deepEqual(actual.map(x => x.REFERENCED_COLUMN_NAME), expected.foreignColumns.map(col => col.name));
      assert.ok(actual.every(x => x.REFERENCED_TABLE_NAME === getTableConfig(expected.foreignTable).name));
    }
    for (const check of cfg.checks) assert.ok(constraints.some(x => x.CONSTRAINT_NAME === check.name && x.CONSTRAINT_TYPE === "CHECK"), check.name);
    const [[info]] = await a.query("SELECT ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?", [name]);
    assert.equal(info.ENGINE, "InnoDB"); assert.equal(info.TABLE_COLLATION, "utf8mb4_unicode_ci");
  }
  console.log("PASS schema: columns/types/null/defaults, indexes, named constraints, ID collation and engine");

  await a.beginTransaction();
  const orm = drizzle(a);
  await orm.insert(aiModels).values([{ modelId: first, displayName: "Synthetic model", createdByStaffId: 0, updatedByStaffId: 0 },
    { modelId: second, displayName: "Synthetic second model", createdByStaffId: 0, updatedByStaffId: 0 }]);
  await orm.insert(aiModels).values({ modelId: first.toUpperCase(), displayName: "Synthetic case test", createdByStaffId: 0, updatedByStaffId: 0 });
  assert.equal((await query(a, "SELECT COUNT(*) AS n FROM ai_models WHERE model_id=?", [first]))[0].n, 1);
  const [created] = await orm.select().from(aiModels).where(eq(aiModels.modelId, first));
  assert.deepEqual([created.enabled, created.orderEnabled, created.translationEnabled], [0, 0, 0]);
  const draft = { modelId: first, inputUsd: "0.100000001", cachedInputUsd: "0.000000000", cacheStatus: "PRICED", outputUsd: "0.500000009",
    serviceTier: "default", conditionsText: "synthetic", sourceUrl: "https://example.invalid/", effectiveFrom: new Date("2026-01-01T00:00:00Z") };
  await orm.insert(aiModelPrices).values(draft);
  await orm.insert(aiModelPrices).values({ ...draft, inputUsd: null, cachedInputUsd: null, cacheStatus: "UNKNOWN", outputUsd: null });
  const prices = await orm.select().from(aiModelPrices).where(eq(aiModelPrices.modelId, first));
  assert.equal(prices.length, 2); assert.notEqual(prices[0].priceVersion, prices[1].priceVersion);
  assert.deepEqual([prices[0].inputUsd, prices[0].cachedInputUsd, prices[0].outputUsd], ["0.100000001", "0.000000000", "0.500000009"]);
  assert.deepEqual([prices[1].inputUsd, prices[1].cachedInputUsd, prices[1].outputUsd], [null, null, null]);
  await assert.rejects(query(a, "INSERT INTO ai_models(model_id,display_name,created_by_staff_id,updated_by_staff_id) VALUES (?, 'duplicate',0,0)", [first]), { code: "ER_DUP_ENTRY" });
  await assert.rejects(query(a, "INSERT INTO ai_model_prices(price_version,model_id,cache_status,service_tier,conditions_text,source_url,effective_from) VALUES (?,?,'UNKNOWN','default','x','x',NOW())", [prices[0].priceVersion, first]), { code: "ER_DUP_ENTRY" });
  await assert.rejects(query(a, "INSERT INTO ai_model_prices(model_id,cache_status,service_tier,conditions_text,source_url,effective_from) VALUES (?,'UNKNOWN','default','x','x',NOW())", [`${first}-missing`]), { code: "ER_NO_REFERENCED_ROW_2" });
  await assert.rejects(query(a, "UPDATE ai_models SET current_price_version=? WHERE model_id=?", [prices[0].priceVersion, second]), { code: "ER_NO_REFERENCED_ROW_2" });
  await query(a, "UPDATE ai_models SET current_price_version=? WHERE model_id=?", [prices[0].priceVersion, first]);
  await assert.rejects(query(a, "DELETE FROM ai_model_prices WHERE price_version=?", [prices[0].priceVersion]), { code: "ER_ROW_IS_REFERENCED_2" });
  await assert.rejects(query(a, "DELETE FROM ai_models WHERE model_id=?", [first]), { code: "ER_ROW_IS_REFERENCED_2" });
  await assert.rejects(query(a, "UPDATE ai_model_prices SET input_usd=-1 WHERE price_version=?", [prices[0].priceVersion]), e => e.errno === 4025);
  await assert.rejects(query(a, "UPDATE ai_models SET enabled=2 WHERE model_id=?", [first]), e => e.errno === 4025);
  await assert.rejects(query(a, "UPDATE ai_model_prices SET currency='EUR' WHERE price_version=?", [prices[0].priceVersion]), e => e.errno === 4025);
  await assert.rejects(query(a, "UPDATE ai_model_prices SET cached_input_usd=NULL WHERE price_version=?", [prices[0].priceVersion]), e => e.errno === 4025);
  await assert.rejects(query(a, "UPDATE ai_model_prices SET effective_until=effective_from WHERE price_version=?", [prices[0].priceVersion]), e => e.errno === 4025);
  await assert.rejects(query(a, "UPDATE ai_model_prices SET approval_status='APPROVED' WHERE price_version=?", [prices[1].priceVersion]), e => e.errno === 4025);
  await assert.rejects(query(a, "INSERT INTO ai_model_discoveries(key_generation,model_id,checked_at) VALUES (18446744073709551615,?,NOW())", [first]), { code: "ER_NO_REFERENCED_ROW_2" });
  const usedPolicyIds = new Set((await query(a, "SELECT policy_id FROM ai_model_safety_policy")).map(row => row.policy_id));
  const unusedPolicyId = Array.from({ length: 256 }, (_, i) => i).find(i => !usedPolicyIds.has(i));
  assert.notEqual(unusedPolicyId, undefined, "an unused safety-policy ID is required for an isolated test");
  await assert.rejects(query(a, "INSERT INTO ai_model_safety_policy(policy_id,max_input_usd) VALUES (?,-1)", [unusedPolicyId]), e => e.errno === 4025);
  await orm.insert(aiModelPrices).values({ ...draft, modelId: second, inputUsd: "2.000000000" });
  const secondPrices = await orm.select().from(aiModelPrices).where(eq(aiModelPrices.modelId, second));
  assert.equal(secondPrices.length, 1); assert.equal(secondPrices[0].inputUsd, "2.000000000");
  await query(a, "SAVEPOINT before_price_change");
  await orm.insert(aiModelPrices).values({ ...draft, inputUsd: "3.000000000" });
  const [newPrice] = await query(a, "SELECT MAX(price_version) AS version FROM ai_model_prices WHERE model_id=?", [first]);
  await query(a, "UPDATE ai_models SET current_price_version=? WHERE model_id=?", [newPrice.version, first]);
  await query(a, "ROLLBACK TO SAVEPOINT before_price_change");
  const [restored] = await query(a, "SELECT current_price_version FROM ai_models WHERE model_id=?", [first]);
  assert.equal(Number(restored.current_price_version), prices[0].priceVersion);
  assert.equal((await query(a, "SELECT COUNT(*) AS n FROM ai_model_prices WHERE model_id=?", [first]))[0].n, 2);
  await a.rollback();
  assert.equal((await query(a, "SELECT COUNT(*) AS n FROM ai_models WHERE model_id IN (?,?)", [first, second]))[0].n, 0);
  assert.equal((await query(a, "SELECT COUNT(*) AS n FROM ai_models WHERE model_id=?", [first.toUpperCase()]))[0].n, 0);
  assert.equal((await query(a, "SELECT COUNT(*) AS n FROM ai_model_prices WHERE model_id IN (?,?)", [first, second]))[0].n, 0);
  assert.equal((await query(b, "SELECT COUNT(*) AS n FROM ai_models WHERE model_id IN (?,?)", [first, second]))[0].n, 0);
  assert.equal((await query(b, "SELECT COUNT(*) AS n FROM ai_model_prices WHERE model_id IN (?,?)", [first, second]))[0].n, 0);
  console.log("PASS Drizzle save/read, independent models, defaults, decimal/null, duplicate, FK, delete protection, CHECK and rollback");

  await query(a, "INSERT INTO ai_models(model_id,display_name,created_by_staff_id,updated_by_staff_id) VALUES (?,'Synthetic lock test',0,0)", [first]);
  committedFixture = true;
  await a.beginTransaction(); await b.beginTransaction();
  const locked = await query(a, "SELECT revision FROM ai_models WHERE model_id=? FOR UPDATE", [first]);
  assert.equal(Number(locked[0].revision), 0);
  let acquired = false;
  const waiting = query(b, "SELECT revision FROM ai_models WHERE model_id=? FOR UPDATE", [first]).then(rows => { acquired = true; return rows; });
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(acquired, false, "second connection must wait for row lock");
  const inserted = await query(a, "INSERT INTO ai_model_prices(model_id,input_usd,cached_input_usd,cache_status,output_usd,service_tier,conditions_text,source_url,effective_from) VALUES (?,'0.1','0.01','PRICED','0.5','default','synthetic','https://example.invalid/',NOW())", [first]);
  committedPrice = inserted.insertId;
  await query(a, "UPDATE ai_models SET revision=revision+1 WHERE model_id=?", [first]);
  await a.commit();
  const observed = await waiting;
  assert.equal(Number(observed[0].revision), 1);
  const stale = await query(b, "UPDATE ai_models SET revision=revision+1 WHERE model_id=? AND revision=0", [first]);
  assert.equal(stale.affectedRows, 0);
  assert.equal((await query(b, "SELECT COUNT(*) AS n FROM ai_model_prices WHERE model_id=?", [first]))[0].n, 1);
  await b.rollback();
  await query(a, "DELETE FROM ai_model_prices WHERE price_version=? AND model_id=?", [committedPrice, first]); committedPrice = null;
  await query(a, "DELETE FROM ai_models WHERE model_id=?", [first]); committedFixture = false;
  assert.equal((await query(a, "SELECT COUNT(*) AS n FROM ai_models WHERE model_id IN (?,?)", [first, second]))[0].n, 0);
  assert.equal((await query(a, "SELECT COUNT(*) AS n FROM ai_model_prices WHERE model_id IN (?,?)", [first, second]))[0].n, 0);
  assert.equal(await settingsHash(), before);
  console.log("PASS two connections: row lock and stale revision rejection; settings unchanged; synthetic rows absent");
} finally {
  await a.rollback().catch(() => {}); await b.rollback().catch(() => {});
  if (committedPrice !== null) await query(a, "DELETE FROM ai_model_prices WHERE price_version=? AND model_id=?", [committedPrice, first]);
  if (committedFixture) await query(a, "DELETE FROM ai_models WHERE model_id=? AND display_name='Synthetic lock test'", [first]);
  await a.end(); await b.end();
}
