import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { getTableConfig } from "drizzle-orm/mysql-core";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const tag = `BATCH_TEST_${randomBytes(8).toString("hex")}`, id = `${tag}_1`, other = `${tag}_2`;
const tables = ["ai_models", "ai_model_prices", "ai_batch_prices", "ai_batch_current_prices", "ai_model_price_reviews", "ai_model_safety_policy", "ai_budget_periods", "ai_cost_reservations", "ai_dispatch_requests", "system_settings", "staff", "audit_logs", "menus", "menu_translations", "ai_knowledge_entries"];
let staffId, pool, baseline;
async function snapshot() {
  const result = {};
  for (const table of tables) { const [rows] = await direct.query(`SELECT * FROM \`${table}\``); result[table] = { n: rows.length, hash: createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex") }; }
  return result;
}
try {
  const [[server]] = await direct.query("SELECT DATABASE() AS name,VERSION() AS version"); assert.equal(server.name, "TDK_POS_TEST");
  baseline = await snapshot();
  const conn = await import("../src/db/index.ts"), schema = await import("../src/db/schema.ts"); pool = conn.pool;
  for (const table of [schema.aiBatchPrices, schema.aiBatchCurrentPrices]) {
    const expected = getTableConfig(table);
    const [columns] = await direct.execute("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION", [expected.name]);
    assert.deepEqual(columns.map(row => row.COLUMN_NAME), expected.columns.map(column => column.name));
    for (const [i, column] of expected.columns.entries()) {
      const normalize = text => text.toLowerCase().replace(/ character set .*$/, "").replace(/\b(bigint|int|tinyint)\(\d+\)/g, "$1");
      assert.equal(normalize(columns[i].COLUMN_TYPE), normalize(column.getSQLType()), column.name);
      assert.equal(columns[i].IS_NULLABLE === "NO", column.notNull || column.primary, column.name);
      if (columns[i].CHARACTER_SET_NAME) {
        const ascii = column.name === "model_id";
        assert.equal(columns[i].CHARACTER_SET_NAME, ascii ? "ascii" : "utf8mb4");
        assert.equal(columns[i].COLLATION_NAME, ascii ? "ascii_bin" : "utf8mb4_unicode_ci");
      }
      if (column.name === "approval_status") assert.equal(String(columns[i].COLUMN_DEFAULT).replace(/^'|'$/g, ""), "DRAFT");
      if (column.name === "revision") assert.equal(Number(columns[i].COLUMN_DEFAULT), 0);
    }
    const [checks] = await direct.execute("SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='CHECK'", [expected.name]);
    assert.deepEqual(checks.map(row => row.CONSTRAINT_NAME).sort(), expected.checks.map(check => check.name).sort());
    const [foreign] = await direct.execute("SELECT COLUMN_NAME,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND REFERENCED_TABLE_NAME IS NOT NULL", [expected.name]);
    for (const key of expected.foreignKeys) { const ref = key.reference(), name = getTableConfig(ref.foreignTable).name; for (const [i, column] of ref.columns.entries()) assert.ok(foreign.some(row => row.COLUMN_NAME === column.name && row.REFERENCED_TABLE_NAME === name && row.REFERENCED_COLUMN_NAME === ref.foreignColumns[i].name)); }
    const [indexes] = await direct.execute("SELECT INDEX_NAME,NON_UNIQUE,COLUMN_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY INDEX_NAME,SEQ_IN_INDEX", [expected.name]);
    assert.deepEqual(indexes.filter(row => row.INDEX_NAME === "PRIMARY").map(row => row.COLUMN_NAME), expected.columns.filter(column => column.primary).map(column => column.name));
    for (const index of expected.indexes) { const rows = indexes.filter(row => row.INDEX_NAME === index.config.name); assert.deepEqual(rows.map(row => row.COLUMN_NAME), index.config.columns.map(column => column.name)); if (index.config.unique) assert.ok(rows.every(row => Number(row.NON_UNIQUE) === 0)); }
    const [[tableInfo]] = await direct.execute("SELECT ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?", [expected.name]);
    assert.equal(tableInfo.ENGINE, "InnoDB"); assert.equal(tableInfo.TABLE_COLLATION, "utf8mb4_unicode_ci");
  }
  globalThis.__batchActualDb = conn.db; globalThis.__batchAuditTable = schema.auditLogs;
  const standard = await import("../src/lib/ai-model-management.ts"), batch = await import("../src/lib/ai-batch-price-management.ts");
  const [staff] = await conn.db.insert(schema.staff).values({ staffCode: tag, name: tag, role: "MANAGER", isActive: 0, adminEnabled: 0 }).$returningId(); staffId = staff.staffId;
  for (const modelId of [id, other]) await conn.db.insert(schema.aiModels).values({ modelId, displayName: tag, createdByStaffId: staffId, updatedByStaffId: staffId });
  const standardInput = { modelId: id, revision: 0, currentPriceVersion: null, pendingReviews: [], currency: "USD", unitTokens: 1000000, contextProfile: "SHORT_272K", surchargeProfile: "NONE_FOR_REQUEST", inputUsd: "1", cachedInputUsd: "0.1", cacheStatus: "PRICED", outputUsd: "5", serviceTier: "default", conditions: "Synthetic standard conditions confirmed", sourceUrl: "https://developers.openai.com/api/docs/pricing", verifiedAt: "2026-01-01", effectiveFrom: "2026-01-01T00:00:00Z", boundedRatesVerified: true };
  const std = await standard.approveManualManagedPrice(standardInput, staffId);
  assert.equal((await batch.getBatchPriceStatus(id)).status, "NO_PRICE");
  const input = { tariffType: "BATCH", modelId: id, modelRevision: 1, currency: "USD", unitTokens: 1000000, cacheStatus: "PRICED", inputUsd: "0.5", cachedInputUsd: "0.05", outputUsd: "2.5", conditions: "Synthetic batch conditions confirmed", sourceUrl: "https://developers.openai.com/api/docs/pricing", supportSourceUrl: "https://developers.openai.com/api/docs/guides/batch", verifiedAt: "2026-01-01", effectiveFrom: "2026-01-01T00:00:00Z" };
  await assert.rejects(batch.createBatchPriceDraft({ ...input, tariffType: "STANDARD" }, staffId));
  await assert.rejects(batch.createBatchPriceDraft({ ...input, cacheStatus: "UNKNOWN", cachedInputUsd: null }, staffId));
  const draft = await batch.createBatchPriceDraft(input, staffId); assert.equal((await batch.getBatchPriceStatus(id)).status, "UNAPPROVED");
  const approval = { tariffType: "BATCH", modelId: id, modelRevision: 1, priceVersion: draft.priceVersion, currentRevision: null, manualConfirmed: true, supportConfirmed: true, boundedRatesVerified: true };
  await assert.rejects(batch.approveBatchPrice({ ...approval, supportConfirmed: false }, staffId));
  await assert.rejects(batch.approveBatchPrice({ ...approval, modelId: other, modelRevision: 0 }, staffId));
  const approved = await batch.approveBatchPrice(approval, staffId); assert.equal(approved.executable, false);
  let state = await batch.getBatchPriceStatus(id); assert.equal(state.status, "APPROVED"); assert.equal(state.currentPrice.inputUsd, "0.500000000");
  const [stdState] = await direct.execute("SELECT current_price_version,revision FROM ai_models WHERE model_id=?", [id]); assert.equal(Number(stdState[0].current_price_version), std.priceVersion); assert.equal(Number(stdState[0].revision), 1);
  const a = await batch.createBatchPriceDraft({ ...input, inputUsd: "0.6", effectiveFrom: "2026-02-01T00:00:00Z" }, staffId), b = await batch.createBatchPriceDraft({ ...input, inputUsd: "0.7", effectiveFrom: "2026-02-01T00:00:00Z" }, staffId);
  const concurrent = await Promise.allSettled([a, b].map(row => batch.approveBatchPrice({ ...approval, priceVersion: row.priceVersion, currentRevision: 0 }, staffId)));
  assert.equal(concurrent.filter(row => row.status === "fulfilled").length, 1); assert.equal(concurrent.filter(row => row.status === "rejected").length, 1);
  state = await batch.getBatchPriceStatus(id); assert.equal(state.currentRevision, 1);
  const [unapproved] = await direct.execute("SELECT price_version FROM ai_batch_prices WHERE model_id=? AND approval_status='DRAFT'", [id]); assert.equal(unapproved.length, 1);
  await assert.rejects(batch.approveBatchPrice({ ...approval, priceVersion: Number(unapproved[0].price_version), currentRevision: 1 }, staffId), /적용 시각/);
  const rollbackDraft = await batch.createBatchPriceDraft({ ...input, inputUsd: "0.9", effectiveFrom: "2026-03-01T00:00:00Z" }, staffId);
  globalThis.__batchFailAudit = true;
  await assert.rejects(batch.approveBatchPrice({ ...approval, priceVersion: rollbackDraft.priceVersion, currentRevision: 1 }, staffId), /TEST_AUDIT_FAILURE/);
  globalThis.__batchFailAudit = false;
  const [[unchanged]] = await direct.execute("SELECT approval_status FROM ai_batch_prices WHERE price_version=?", [rollbackDraft.priceVersion]); assert.equal(unchanged.approval_status, "DRAFT");
  assert.equal((await batch.getBatchPriceStatus(id)).currentRevision, 1);
  await assert.rejects(direct.execute("INSERT INTO ai_batch_current_prices(model_id,price_version) VALUES (?,?)", [other, draft.priceVersion]), e => e?.code === "ER_NO_REFERENCED_ROW_2");
  const batchOnly = await batch.createBatchPriceDraft({ ...input, modelId: other, modelRevision: 0 }, staffId);
  await batch.approveBatchPrice({ ...approval, modelId: other, modelRevision: 0, priceVersion: batchOnly.priceVersion, currentRevision: null }, staffId);
  const [[batchOnlyModel]] = await direct.execute("SELECT current_price_version FROM ai_models WHERE model_id=?", [other]); assert.equal(batchOnlyModel.current_price_version, null);
  const mixedDraft = await batch.createBatchPriceDraft({ ...input, inputUsd: "0.8", effectiveFrom: "2026-03-01T00:00:00Z" }, staffId);
  await direct.beginTransaction(); await direct.execute("SELECT model_id FROM ai_models WHERE model_id=? FOR UPDATE", [id]);
  let finished = 0;
  const mixed = Promise.allSettled([
    standard.approveManualManagedPrice({ ...standardInput, revision: 1, currentPriceVersion: std.priceVersion, inputUsd: "1.1", effectiveFrom: "2026-02-01T00:00:00Z" }, staffId).finally(() => { finished++; }),
    batch.approveBatchPrice({ ...approval, priceVersion: mixedDraft.priceVersion, currentRevision: 1 }, staffId).finally(() => { finished++; }),
  ]);
  await new Promise(resolve => setTimeout(resolve, 200)); assert.equal(finished, 0); await direct.commit();
  const mixedResults = await mixed; assert.equal(mixedResults[0].status, "fulfilled");
  if (mixedResults[1].status === "rejected") assert.match(String(mixedResults[1].reason), /모델 정보가 변경/);
  const [[afterMixed]] = await direct.execute("SELECT current_price_version,revision FROM ai_models WHERE model_id=?", [id]);
  assert.equal(Number(afterMixed.current_price_version), mixedResults[0].value.priceVersion); assert.equal(Number(afterMixed.revision), 2);
  state = await batch.getBatchPriceStatus(id);
  assert.equal(state.currentRevision, mixedResults[1].status === "fulfilled" ? 2 : 1);
  console.log(JSON.stringify({ database: server.name, version: server.version, test: "PASS", actualAuthentication: "MOCKED", apiCalls: 0 }));
} finally {
  if (staffId) {
    await direct.execute("DELETE FROM ai_batch_current_prices WHERE model_id IN (?,?)", [id, other]);
    await direct.execute("DELETE FROM ai_batch_prices WHERE model_id IN (?,?)", [id, other]);
    await direct.execute("UPDATE ai_models SET current_price_version=NULL WHERE model_id IN (?,?)", [id, other]);
    await direct.execute("DELETE FROM ai_model_prices WHERE model_id IN (?,?)", [id, other]);
    await direct.execute("DELETE FROM audit_logs WHERE staff_id=? AND entity_type='AI_MODEL'", [staffId]);
    await direct.execute("DELETE FROM ai_models WHERE model_id IN (?,?)", [id, other]);
    await direct.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
    const [[remaining]] = await direct.execute("SELECT (SELECT COUNT(*) FROM ai_models WHERE model_id IN (?,?)) AS models,(SELECT COUNT(*) FROM ai_batch_prices WHERE model_id IN (?,?)) AS prices,(SELECT COUNT(*) FROM staff WHERE staff_code=?) AS staff,(SELECT COUNT(*) FROM audit_logs WHERE staff_id=?) AS audit", [id, other, id, other, tag, staffId]);
    assert.ok(Object.values(remaining).every(n => Number(n) === 0)); assert.deepEqual(await snapshot(), baseline);
    console.log(JSON.stringify({ syntheticRemaining: 0, protectedHashes: "MATCH" }));
  }
  delete globalThis.__batchActualDb; delete globalThis.__batchAuditTable; delete globalThis.__batchFailAudit;
  if (pool) await pool.end(); await direct.end();
}
