import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { getTableConfig } from "drizzle-orm/mysql-core";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const tag = `BUDGET_TEST_${randomBytes(8).toString("hex")}`;
const year = 9000 + randomBytes(2).readUInt16BE(0) % 900;
const periods = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(month => `${year}-${String(month).padStart(2, "0")}`);
periods.push(`${year + 1}-01`);
for(let month=2;month<=12;month++) periods.push(`${year + 1}-${String(month).padStart(2,"0")}`);
periods.push(`${year + 2}-01`);
periods.push(`${year + 2}-02`);
for(let month=3;month<=10;month++) periods.push(`${year + 2}-${String(month).padStart(2,"0")}`);
let pool, staffId, priceVersion, baseline;
const dailyIntegration = process.env.AI_DAILY_INTEGRATION === "1";
const dailyKey = `test_daily_budget_${randomBytes(8).toString("hex")}`;
const protectedTables = ["ai_models", "ai_model_prices", "ai_model_safety_policy", "ai_budget_periods", "ai_cost_reservations", "system_settings", "staff", "audit_logs", "menus", "menu_translations", "menu_localization_sources", "menu_localization_entries", "ai_knowledge_entries", "ai_knowledge_localization_sources", "ai_knowledge_localization_entries"];
const dispatchTest = process.env.AI_DISPATCH_INTEGRATION === "1";
if (dispatchTest || dailyIntegration) protectedTables.push("ai_dispatch_requests");
async function snapshot() {
  const result = {};
  for (const table of protectedTables) {
    const [rows] = await direct.query(`SELECT * FROM \`${table}\``);
    result[table] = { count: rows.length, hash: createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex") };
  }
  return result;
}
try {
  const [[server]] = await direct.query("SELECT DATABASE() AS name, VERSION() AS version, SUBSTRING_INDEX(CURRENT_USER(),'@',1) AS account, @@tx_isolation AS isolation_level");
  assert.equal(server.name, "TDK_POS_TEST");
  const [tables] = await direct.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('ai_budget_periods','ai_cost_reservations')");
  assert.equal(tables.length, 2, "Apply TEST migration first");
  baseline = await snapshot();
  const { db, pool: appPool } = await import("../src/db/index.ts"); pool = appPool;
  globalThis.__costActualDb = db;
  assert.equal((await pool.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
  const schema = await import("../src/db/schema.ts");
  for (const table of [schema.aiBudgetPeriods, schema.aiCostReservations, ...(dispatchTest || dailyIntegration ? [schema.aiDispatchRequests] : [])]) {
    const expected = getTableConfig(table);
    const [tableMeta] = await direct.execute("SELECT ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?", [expected.name]);
    assert.equal(tableMeta[0].ENGINE, "InnoDB"); assert.equal(tableMeta[0].TABLE_COLLATION, "utf8mb4_unicode_ci");
    const [columns] = await direct.execute("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION", [expected.name]);
    assert.deepEqual(columns.map(row => row.COLUMN_NAME), expected.columns.map(column => column.name));
    for (const [index, column] of expected.columns.entries()) {
      const clean = value => value.toLowerCase().replace(/ character set .*$/, "").replace(/\b(bigint|int|tinyint)\(\d+\)/g, "$1");
      assert.equal(clean(columns[index].COLUMN_TYPE), clean(column.getSQLType()), column.name);
      assert.equal(columns[index].IS_NULLABLE === "NO", column.notNull || column.primary, column.name);
      if (column.getSQLType().startsWith("varchar") || /^(?:char|enum)/.test(column.getSQLType())) {
        const ascii = ["request_id", "model_id", "response_id", "response_model"].includes(column.name);
        assert.equal(columns[index].CHARACTER_SET_NAME, ascii ? "ascii" : "utf8mb4", column.name);
        assert.equal(columns[index].COLLATION_NAME, ascii ? "ascii_bin" : "utf8mb4_unicode_ci", column.name);
      }
      if (column.name === "spent_nano_usd" || column.name === "reserved_nano_usd") assert.equal(Number(columns[index].COLUMN_DEFAULT), 0, column.name);
      if (expected.name === "ai_dispatch_requests" && column.name === "state") assert.equal(String(columns[index].COLUMN_DEFAULT).replace(/^'|'$/g, ""), "RESERVED");
    }
    const [indexes] = await direct.execute("SELECT INDEX_NAME,NON_UNIQUE,COLUMN_NAME,SEQ_IN_INDEX FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY INDEX_NAME,SEQ_IN_INDEX", [expected.name]);
    const expectedPrimary = expected.primaryKeys.length ? expected.primaryKeys[0].columns.map(column => column.name) : expected.columns.filter(column => column.primary).map(column => column.name);
    assert.deepEqual(indexes.filter(row => row.INDEX_NAME === "PRIMARY").map(row => row.COLUMN_NAME), expectedPrimary);
    for (const index of expected.indexes) {
      const actual = indexes.filter(row => row.INDEX_NAME === index.config.name);
      assert.deepEqual(actual.map(row => row.COLUMN_NAME), index.config.columns.map(column => column.name));
      if (index.config.unique) assert.ok(actual.every(row => Number(row.NON_UNIQUE) === 0));
    }
    const [checks] = await direct.execute("SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='CHECK'", [expected.name]);
    assert.deepEqual(checks.map(row => row.CONSTRAINT_NAME).sort(), expected.checks.map(check => check.name).sort());
    const [foreign] = await direct.execute("SELECT k.CONSTRAINT_NAME,k.COLUMN_NAME,k.REFERENCED_TABLE_NAME,k.REFERENCED_COLUMN_NAME,k.ORDINAL_POSITION,r.DELETE_RULE FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.TABLE_NAME=k.TABLE_NAME AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME=? AND k.REFERENCED_TABLE_NAME IS NOT NULL ORDER BY k.CONSTRAINT_NAME,k.ORDINAL_POSITION", [expected.name]);
    for (const key of expected.foreignKeys) {
      const ref = key.reference(), target = getTableConfig(ref.foreignTable).name;
      for (const [index, column] of ref.columns.entries()) assert.ok(foreign.some(row => row.COLUMN_NAME === column.name && row.REFERENCED_TABLE_NAME === target && row.REFERENCED_COLUMN_NAME === ref.foreignColumns[index].name && (!key.onDelete || row.DELETE_RULE.toLowerCase() === key.onDelete)), `${expected.name}.${column.name}`);
    }
  }
  const [occupied] = await direct.query(`SELECT period_key FROM ai_budget_periods WHERE period_key IN (${periods.map(() => "?").join(",")})`, periods);
  assert.equal(occupied.length, 0, "Synthetic budget periods must not already exist");
  const [createdStaff] = await db.insert(schema.staff).values({ staffCode: tag, name: tag, role: "MANAGER", isActive: 0, adminEnabled: 0 }).$returningId(); staffId = createdStaff.staffId;
  await direct.beginTransaction();
  try {
    for (const [periodKey, area, limit] of [[periods[8], "OTHER", "1"], [`${year}-13`, "GLOBAL", "1"], [periods[8], "GLOBAL", "-1"]]) {
      await assert.rejects(direct.execute("INSERT INTO ai_budget_periods (period_key,area,budget_nano_usd,updated_by_staff_id) VALUES (?,?,?,?)", [periodKey, area, limit, staffId]), error => error?.errno === 4025 && error?.sqlState === "23000");
    }
  } finally { await direct.rollback(); }
  await db.insert(schema.aiModels).values({ modelId: tag, displayName: tag, createdByStaffId: staffId, updatedByStaffId: staffId });
  const [createdPrice] = await db.insert(schema.aiModelPrices).values({ modelId: tag, inputUsd: "1", outputUsd: "1", cachedInputUsd: null, cacheStatus: "UNSUPPORTED", serviceTier: "default", conditionsText: "synthetic", sourceUrl: "https://example.invalid", effectiveFrom: new Date(), approvalStatus: "DRAFT" }).$returningId(); priceVersion = createdPrice.priceVersion;
  globalThis.__costFixture = { period: periods[0], dailyKey, context: { modelId: tag, outputTokenBound: 100, keyGeneration: 1, priceVersion, modelRevision: 0, inputUsd: "1", outputUsd: "1", cachedInputUsd: "0.1", cacheWrite30mUsd: "1", cacheWriteCondition: "STANDARD_30M" } };
  if(dailyIntegration) await direct.execute("INSERT INTO system_settings (setting_key,setting_value) VALUES (?,?)",[dailyKey,JSON.stringify({budget:null,revision:0})]);
  const service = await import("../src/lib/ai-cost-reservation.ts");
  async function budget(period, globalLimit, adminLimit, customerLimit, cap = "10000000") {
    await db.insert(schema.aiBudgetPeriods).values([["GLOBAL", globalLimit], ["ADMIN", adminLimit], ["CUSTOMER", customerLimit]].map(([area, limit]) => ({ periodKey: period, area, budgetNanoUsd: limit, requestCapNanoUsd: cap, updatedByStaffId: staffId })));
  }
  async function race(period, requests) {
    globalThis.__costFixture.period = period;
    await direct.beginTransaction();
    await direct.execute("SELECT period_key FROM ai_budget_periods WHERE period_key=? AND area='GLOBAL' FOR UPDATE", [period]);
    let finished = 0;
    const jobs = requests.map(input => service.reserveAiCost(input).finally(() => { finished++; }));
    const all = Promise.allSettled(jobs);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal(finished, 0);
    await direct.commit();
    return all;
  }
  const req = purpose => ({ requestId: randomUUID(), purpose, inputTokenBound: 100, actorStaffId: staffId });
  if(!dailyIntegration) {
  for (const [index, purposes] of [[0, ["ADMIN_TRANSLATION", "ADMIN_DESCRIPTION_GENERATION"]], [1, ["ORDER", "TRANSLATION"]], [2, ["ADMIN_TRANSLATION", "ORDER"]]]) {
    await budget(periods[index], index === 2 ? "300000" : "1000000", index === 2 ? "1000000" : "300000", index === 2 ? "1000000" : "300000");
    const outcomes = await race(periods[index], purposes.map(req));
    assert.equal(outcomes.filter(row => row.status === "fulfilled").length, 1);
    assert.equal(outcomes.filter(row => row.status === "rejected" && /BUDGET_LIMIT/.test(String(row.reason))).length, 1);
    const [totals] = await direct.execute("SELECT area,reserved_nano_usd FROM ai_budget_periods WHERE period_key=? ORDER BY area", [periods[index]]);
    assert.equal(totals.find(row => row.area === "GLOBAL").reserved_nano_usd, "200000");
    assert.equal(totals.filter(row => row.area !== "GLOBAL").reduce((sum, row) => sum + BigInt(row.reserved_nano_usd), 0n), 200000n);
    if (index < 2) assert.equal(totals.find(row => row.area === (index === 0 ? "CUSTOMER" : "ADMIN")).reserved_nano_usd, "0");
  }
  await budget(periods[3], "1000000", "1000000", "1000000");
  const repeated = req("ORDER"), duplicate = await race(periods[3], [repeated, repeated]);
  assert.equal(duplicate.filter(row => row.status === "fulfilled").length, 2);
  assert.equal(duplicate.filter(row => row.status === "fulfilled" && row.value.duplicate).length, 1);
  await assert.rejects(service.reserveAiCost({ ...repeated, inputTokenBound: 101 }), /REQUEST_ID_CONFLICT/);
  await assert.rejects(service.reserveAiCost({ ...repeated, purpose: "TRANSLATION" }), /REQUEST_ID_CONFLICT/);
  await assert.rejects(service.reserveAiCost({ ...repeated, purpose: "ADMIN_TRANSLATION" }), /REQUEST_ID_CONFLICT/);
  await assert.rejects(service.reserveAiCost({ ...repeated, actorStaffId: null }), /REQUEST_ID_CONFLICT/);
  globalThis.__costFixture.context = { ...globalThis.__costFixture.context, priceVersion: priceVersion + 1000000 };
  await assert.rejects(service.reserveAiCost(repeated), /REQUEST_ID_CONFLICT/);
  globalThis.__costFixture.context = { ...globalThis.__costFixture.context, priceVersion };
  globalThis.__costFixture.context = { ...globalThis.__costFixture.context, modelId: `${tag}_other` };
  await assert.rejects(service.reserveAiCost(repeated), /REQUEST_ID_CONFLICT/);
  globalThis.__costFixture.context = { ...globalThis.__costFixture.context, modelId: tag };
  await budget(periods[4], "1000000", "1000000", "1000000");
  globalThis.__costFixture.period = periods[4];
  await assert.rejects(service.reserveAiCost(repeated), /REQUEST_ID_CONFLICT/);
  globalThis.__costFixture.period = periods[3];
  await direct.execute("UPDATE ai_cost_reservations SET transport_state='UNKNOWN' WHERE request_id=?", [repeated.requestId]);
  await assert.rejects(service.releaseAiCost(repeated.requestId), /TRANSPORT_UNCERTAIN/);
  await direct.execute("UPDATE ai_cost_reservations SET transport_state='NOT_SENT' WHERE request_id=?", [repeated.requestId]);
  const releases = await Promise.all([service.releaseAiCost(repeated.requestId), service.releaseAiCost(repeated.requestId)]);
  assert.equal(releases.filter(row => row.duplicate).length, 1);
  const [empty] = await direct.execute("SELECT reserved_nano_usd FROM ai_budget_periods WHERE period_key=?", [periods[3]]);
  assert.ok(empty.every(row => row.reserved_nano_usd === "0"));
  await budget(periods[5], "300000", "300000", "300000");
  globalThis.__costFixture.period = periods[5];
  const releasedRequest = req("ORDER"), nextRequest = req("ORDER");
  await service.reserveAiCost(releasedRequest);
  await direct.beginTransaction();
  await direct.execute("SELECT period_key FROM ai_budget_periods WHERE period_key=? AND area='GLOBAL' FOR UPDATE", [periods[5]]);
  let finished = 0;
  const releaseAndReserve = Promise.allSettled([
    service.releaseAiCost(releasedRequest.requestId).finally(() => { finished++; }),
    service.reserveAiCost(nextRequest).finally(() => { finished++; }),
  ]);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(finished, 0); await direct.commit();
  const outcomes = await releaseAndReserve;
  assert.equal(outcomes[0].status, "fulfilled");
  if (outcomes[1].status === "rejected") assert.match(String(outcomes[1].reason), /BUDGET_LIMIT/);
  const [postRace] = await direct.execute("SELECT area,reserved_nano_usd FROM ai_budget_periods WHERE period_key=?", [periods[5]]);
  const [postReservations] = await direct.execute("SELECT max_nano_usd FROM ai_cost_reservations WHERE period_key=? AND status='RESERVED'", [periods[5]]);
  const remainingTotal = postReservations.reduce((sum, row) => sum + BigInt(row.max_nano_usd), 0n);
  assert.equal(BigInt(postRace.find(row => row.area === "GLOBAL").reserved_nano_usd), remainingTotal);
  assert.equal(BigInt(postRace.find(row => row.area === "CUSTOMER").reserved_nano_usd), remainingTotal);
  await budget(periods[6], "1000000", "1000000", "1000000");
  globalThis.__costFixture.period = periods[6];
  for (const fail of ["afterInsert", "afterFirstUpdate"]) {
    const failureRequest = req("ORDER");
    globalThis.__costFixture.fail = fail;
    await assert.rejects(service.reserveAiCost(failureRequest), /TEST_FAILURE_AFTER_/);
    globalThis.__costFixture.fail = null;
    const [[failed]] = await direct.execute("SELECT COUNT(*) AS n FROM ai_cost_reservations WHERE request_id=?", [failureRequest.requestId]);
    const [failureBudgets] = await direct.execute("SELECT reserved_nano_usd,revision FROM ai_budget_periods WHERE period_key=?", [periods[6]]);
    assert.equal(failed.n, 0); assert.ok(failureBudgets.every(row => row.reserved_nano_usd === "0" && Number(row.revision) === 0));
  }
  const releaseRollback = req("ORDER"); await service.reserveAiCost(releaseRollback);
  globalThis.__costFixture.fail = "afterFirstUpdate";
  await assert.rejects(service.releaseAiCost(releaseRollback.requestId), /TEST_FAILURE_AFTER_FIRST_UPDATE/);
  globalThis.__costFixture.fail = null;
  const [[restored]] = await direct.execute("SELECT status FROM ai_cost_reservations WHERE request_id=?", [releaseRollback.requestId]);
  const [restoredBudgets] = await direct.execute("SELECT area,reserved_nano_usd FROM ai_budget_periods WHERE period_key=?", [periods[6]]);
  assert.equal(restored.status, "RESERVED");
  assert.equal(restoredBudgets.find(row => row.area === "GLOBAL").reserved_nano_usd, "200000");
  assert.equal(restoredBudgets.find(row => row.area === "CUSTOMER").reserved_nano_usd, "200000");
  await service.releaseAiCost(releaseRollback.requestId);
  await budget(periods[7], "999999999999999999", "999999999999999999", "999999999999999999", "999999999999999999");
  globalThis.__costFixture.period = periods[7];
  globalThis.__costFixture.context = { ...globalThis.__costFixture.context, inputUsd: "10000000000", outputUsd: "1" };
  const preciseRequest = { ...req("ORDER"), inputTokenBound: 1000 };
  const precise = await service.reserveAiCost(preciseRequest);
  assert.ok(BigInt(precise.maxNanoUsd) > BigInt(Number.MAX_SAFE_INTEGER));
  const [[persisted]] = await direct.execute("SELECT max_nano_usd FROM ai_cost_reservations WHERE request_id=?", [preciseRequest.requestId]);
  assert.equal(persisted.max_nano_usd, precise.maxNanoUsd);
  await service.releaseAiCost(preciseRequest.requestId);
  await assert.rejects(direct.execute("UPDATE ai_budget_periods SET reserved_nano_usd=-1 WHERE period_key=? AND area='GLOBAL'", [periods[7]]), error => error?.errno === 4025 && error?.sqlState === "23000");
  if (dispatchTest) {
    await budget(periods[8], "2000000", "2000000", "2000000");
    globalThis.__costFixture.period = periods[8];
    globalThis.__costFixture.context = { ...globalThis.__costFixture.context, inputUsd: "1", outputUsd: "1", cachedInputUsd: "0.1", cacheStatus: "PRICED", chargesVerified: true };
    const dispatch = await import("../src/lib/ai-dispatch-claim.ts");
    const fingerprint = await import("../src/lib/ai-dispatch-fingerprint.ts");
    const make = () => ({ ...req("ORDER"), dispatch: { subjectHash: "a".repeat(64), idempotencyHash: randomBytes(32).toString("hex"), requestDigest: "c".repeat(64) } });
    const bind = value => fingerprint.dispatchBinding({ ...value.dispatch, purpose: value.purpose, modelId: tag, priceVersion, inputTokenBound: value.inputTokenBound, outputTokenBound: 100 });
    const claimFor = value => ({ requestId: value.requestId, subjectHash: value.dispatch.subjectHash, fingerprint: bind(value).fingerprint, purpose: value.purpose, actorStaffId: staffId });
    const first = make(); await service.reserveAiCost(first);
    const legacy = req("ORDER"); await service.reserveAiCost(legacy);
    await assert.rejects(dispatch.acquireAiDispatch({ requestId: legacy.requestId, subjectHash: "a".repeat(64), fingerprint: "b".repeat(64), purpose: legacy.purpose, actorStaffId: staffId }), /NOT_FOUND_OR_DENIED/);
    const [[legacyRow]] = await direct.execute("SELECT r.status,r.transport_state,COUNT(d.request_id) AS request_count FROM ai_cost_reservations r LEFT JOIN ai_dispatch_requests d ON d.request_id=r.request_id WHERE r.request_id=? GROUP BY r.request_id,r.status,r.transport_state", [legacy.requestId]);
    assert.equal(legacyRow.status, "RESERVED"); assert.equal(legacyRow.transport_state, "NOT_SENT"); assert.equal(legacyRow.request_count, 0);
    await service.releaseAiCost(legacy.requestId);
    const [[initial]] = await direct.execute("SELECT r.status,r.transport_state,r.max_nano_usd,d.state,d.fingerprint,d.subject_hash FROM ai_cost_reservations r JOIN ai_dispatch_requests d ON d.request_id=r.request_id WHERE r.request_id=?", [first.requestId]);
    assert.equal(initial.status, "RESERVED"); assert.equal(initial.transport_state, "NOT_SENT"); assert.equal(initial.state, "RESERVED");
    assert.equal(initial.max_nano_usd, "200000"); assert.equal(initial.fingerprint, bind(first).fingerprint); assert.equal(initial.subject_hash, first.dispatch.subjectHash);
    const duplicateKey = { ...first, requestId: randomUUID() };
    await assert.rejects(service.reserveAiCost(duplicateKey), error => /duplicate/i.test(String(error)) || error?.cause?.code === "ER_DUP_ENTRY");
    const [[duplicateRow]] = await direct.execute("SELECT COUNT(*) AS n FROM ai_cost_reservations WHERE request_id=?", [duplicateKey.requestId]);
    assert.equal(duplicateRow.n, 0);
    await assert.rejects(dispatch.acquireAiDispatch({ ...claimFor(first), subjectHash: "b".repeat(64) }), /NOT_FOUND_OR_DENIED/);
    await assert.rejects(dispatch.acquireAiDispatch({ ...claimFor(first), fingerprint: "d".repeat(64) }), /CONFLICT/);
    await direct.beginTransaction(); await direct.execute("SELECT request_id FROM ai_cost_reservations WHERE request_id=? FOR UPDATE", [first.requestId]);
    let claimsFinished = 0;
    const claims = Promise.all([dispatch.acquireAiDispatch(claimFor(first)).finally(() => { claimsFinished++; }), dispatch.acquireAiDispatch(claimFor(first)).finally(() => { claimsFinished++; })]);
    await new Promise(resolve => setTimeout(resolve, 200)); assert.equal(claimsFinished, 0); await direct.commit();
    const results = await claims; assert.equal(results.filter(row => row.acquired).length, 1);
    assert.equal((await dispatch.acquireAiDispatch(claimFor(first))).acquired, false);
    await assert.rejects(service.releaseAiCost(first.requestId), /TRANSPORT_UNCERTAIN/);
    const second = make(); await service.reserveAiCost(second);
    const collision = await Promise.allSettled([dispatch.acquireAiDispatch(claimFor(second)), service.releaseAiCost(second.requestId)]);
    assert.equal(collision.filter(row => row.status === "fulfilled" && (row.value.acquired === true || row.value.status === "RELEASED")).length, 1);
    const [[raced]] = await direct.execute("SELECT r.status,r.transport_state,d.state FROM ai_cost_reservations r JOIN ai_dispatch_requests d ON d.request_id=r.request_id WHERE r.request_id=?", [second.requestId]);
    if (raced.status === "RELEASED") { assert.equal(raced.state, "RELEASED"); assert.equal(raced.transport_state, "NOT_SENT"); }
    else { assert.equal(raced.state, "DISPATCHING"); assert.equal(raced.transport_state, "UNKNOWN"); }
    const third = make(); await service.reserveAiCost(third);
    for (const [failure, expected] of [["afterFirstUpdate", /TEST_FAILURE_AFTER_FIRST_UPDATE/], ["afterSecondUpdate", /TEST_FAILURE_AFTER_SECOND_UPDATE/]]) {
      globalThis.__costFixture.fail = failure;
      await assert.rejects(dispatch.acquireAiDispatch(claimFor(third)), expected);
      globalThis.__costFixture.fail = null;
      const [[untouched]] = await direct.execute("SELECT r.transport_state,d.state FROM ai_cost_reservations r JOIN ai_dispatch_requests d ON d.request_id=r.request_id WHERE r.request_id=?", [third.requestId]);
      assert.equal(untouched.transport_state, "NOT_SENT"); assert.equal(untouched.state, "RESERVED");
    }
    await service.releaseAiCost(third.requestId);
    const [[released]] = await direct.execute("SELECT r.status,d.state FROM ai_cost_reservations r JOIN ai_dispatch_requests d ON d.request_id=r.request_id WHERE r.request_id=?", [third.requestId]);
    assert.equal(released.status, "RELEASED"); assert.equal(released.state, "RELEASED");
    if (process.env.AI_SETTLEMENT_INTEGRATION === "1") {
      const settlement = await import("../src/lib/ai-cost-settlement.ts");
      const { saveAiEvidence } = await import("../src/lib/ai-execution-evidence.ts");
      const saveAdminEvidence = async (value, evidence) => {
        const identity = { requestId:value.requestId, purpose:value.purpose, actorStaffId:value.actorStaffId, inputTokenBound:value.inputTokenBound, ...value.dispatch };
        assert.equal((await saveAiEvidence(identity,bind(value).fingerprint,evidence)).state,"RESPONSE_RECEIVED");
      };
      const usage = { inputTokens: 100, cachedInputTokens: 40, outputTokens: 50, reasoningTokens: 10, totalTokens: 150 };
      const settledInput = { ...claimFor(first), responseId: `res_${randomBytes(8).toString("hex")}`, responseModel: tag, usage };
      const concurrent = await Promise.all([settlement.settleAiCost(settledInput), settlement.settleAiCost(settledInput)]);
      assert.equal(concurrent.filter(row => row.duplicate).length, 1);
      assert.ok(concurrent.every(row => row.status === "SETTLED" && row.actualNanoUsd === "114000"));
      await assert.rejects(settlement.settleAiCost({ ...settledInput, usage: { ...usage, outputTokens: 51 } }), /CONFLICT/);
      await assert.rejects(service.releaseAiCost(first.requestId), /TRANSPORT_UNCERTAIN/);
      const [[saved]] = await direct.execute("SELECT r.status,d.state,d.actual_nano_usd,d.reservation_overrun FROM ai_cost_reservations r JOIN ai_dispatch_requests d ON d.request_id=r.request_id WHERE r.request_id=?", [first.requestId]);
      assert.equal(saved.status, "SETTLED"); assert.equal(saved.state, "SETTLED"); assert.equal(saved.actual_nano_usd, "114000"); assert.equal(saved.reservation_overrun, 0);
      const fourth = make(); await service.reserveAiCost(fourth); await dispatch.acquireAiDispatch(claimFor(fourth));
      const retry = { ...claimFor(fourth), responseId: `res_${randomBytes(8).toString("hex")}`, responseModel: tag, usage };
      const [budgetBeforeFailure] = await direct.execute("SELECT area,reserved_nano_usd,spent_nano_usd,revision FROM ai_budget_periods WHERE period_key=? ORDER BY area", [periods[8]]);
      for (const fail of ["afterFirstUpdate", "afterSecondUpdate", "afterThirdUpdate", "afterFourthUpdate"]) {
        globalThis.__costFixture.fail = fail;
        await assert.rejects(settlement.settleAiCost(retry), /TEST_FAILURE_AFTER_/);
        globalThis.__costFixture.fail = null;
        const [[rolledBack]] = await direct.execute("SELECT r.status,d.state,d.actual_nano_usd FROM ai_cost_reservations r JOIN ai_dispatch_requests d ON d.request_id=r.request_id WHERE r.request_id=?", [fourth.requestId]);
        assert.equal(rolledBack.status, "RESERVED"); assert.equal(rolledBack.state, "DISPATCHING"); assert.equal(rolledBack.actual_nano_usd, null);
        const [budgetAfterFailure] = await direct.execute("SELECT area,reserved_nano_usd,spent_nano_usd,revision FROM ai_budget_periods WHERE period_key=? ORDER BY area", [periods[8]]);
        assert.deepEqual(budgetAfterFailure, budgetBeforeFailure);
      }
      const missing = await settlement.settleAiCost({ ...retry, usage: null }); assert.equal(missing.status, "UNKNOWN");
      globalThis.__costFixture.fail = "afterCommit";
      await assert.rejects(settlement.settleAiCost(retry), /TEST_FAILURE_AFTER_COMMIT/);
      globalThis.__costFixture.fail = null;
      const [[committed]] = await direct.execute("SELECT r.status,d.state,d.actual_nano_usd FROM ai_cost_reservations r JOIN ai_dispatch_requests d ON d.request_id=r.request_id WHERE r.request_id=?", [fourth.requestId]);
      assert.equal(committed.status, "SETTLED"); assert.equal(committed.state, "SETTLED"); assert.equal(committed.actual_nano_usd, "114000");
      const final = await settlement.settleAiCost(retry); assert.equal(final.actualNanoUsd, "114000"); assert.equal(final.duplicate, true);
      const admin = { ...make(), purpose: "ADMIN_TRANSLATION" }; await service.reserveAiCost(admin); await dispatch.acquireAiDispatch(claimFor(admin));
      const equalUsage = { inputTokens: 0, cachedInputTokens: 0, cacheWrite30mTokens:0, cacheWrite12hTokens:0, outputTokens: 200, reasoningTokens: 0, totalTokens: 200 };
      const adminSettlement = { ...claimFor(admin), responseId: `res_${randomBytes(8).toString("hex")}`, responseModel: tag, usage: equalUsage };
      await saveAdminEvidence(admin,adminSettlement);
      const fresh = make();
      await direct.beginTransaction(); await direct.execute("SELECT period_key FROM ai_budget_periods WHERE period_key=? AND area='GLOBAL' FOR UPDATE", [periods[8]]);
      let waited = 0;
      const mixedRace = Promise.all([settlement.settleAiCost(adminSettlement).finally(() => { waited++; }), service.reserveAiCost(fresh).finally(() => { waited++; })]);
      await new Promise(resolve => setTimeout(resolve, 200)); assert.equal(waited, 0); await direct.commit();
      const [adminResult] = await mixedRace; assert.equal(adminResult.actualNanoUsd, "200000"); assert.equal(adminResult.overrun, false);
      await service.releaseAiCost(fresh.requestId);
      const [mixedBudgets] = await direct.execute("SELECT area,spent_nano_usd FROM ai_budget_periods WHERE period_key=?", [periods[8]]);
      assert.equal(mixedBudgets.find(row => row.area === "ADMIN").spent_nano_usd, "200000");
      assert.equal(mixedBudgets.find(row => row.area === "CUSTOMER").spent_nano_usd, "228000");
      assert.equal(mixedBudgets.find(row => row.area === "GLOBAL").spent_nano_usd, "428000");
      const combinations = [["ORDER", "ORDER"], ["ORDER", "ADMIN_TRANSLATION"], ["ADMIN_TRANSLATION", "ADMIN_TRANSLATION"], ["ADMIN_TRANSLATION", "ORDER"]];
      for (const [index, [settlingPurpose, reservingPurpose]] of combinations.entries()) {
        const period = periods[[4, 9, 10, 11][index]];
        if (index > 0) await budget(period, "1000000", "1000000", "1000000");
        globalThis.__costFixture.period = period;
        const settling = { ...make(), purpose: settlingPurpose }, reserving = { ...make(), purpose: reservingPurpose };
        await service.reserveAiCost(settling); await dispatch.acquireAiDispatch(claimFor(settling));
        const data = { ...claimFor(settling), responseId: `res_${randomBytes(8).toString("hex")}`, responseModel: tag, usage: settlingPurpose === "ADMIN_TRANSLATION" ? {...usage,cacheWrite30mTokens:0,cacheWrite12hTokens:0} : usage };
        if (settlingPurpose === "ADMIN_TRANSLATION") await saveAdminEvidence(settling,data);
        await direct.beginTransaction(); await direct.execute("SELECT period_key FROM ai_budget_periods WHERE period_key=? AND area='GLOBAL' FOR UPDATE", [period]);
        let done = 0;
        const pending = Promise.all([settlement.settleAiCost(data).finally(() => { done++; }), service.reserveAiCost(reserving).finally(() => { done++; })]);
        await new Promise(resolve => setTimeout(resolve, 200)); assert.equal(done, 0); await direct.commit();
        await pending;
        const [totals] = await direct.execute("SELECT area,spent_nano_usd,reserved_nano_usd FROM ai_budget_periods WHERE period_key=?", [period]);
        assert.equal(totals.find(row => row.area === "GLOBAL").spent_nano_usd, "114000");
        assert.equal(totals.find(row => row.area === "GLOBAL").reserved_nano_usd, "200000");
        assert.equal(totals.find(row => row.area === (settlingPurpose === "ORDER" ? "CUSTOMER" : "ADMIN")).spent_nano_usd, "114000");
        assert.equal(totals.find(row => row.area === (reservingPurpose === "ORDER" ? "CUSTOMER" : "ADMIN")).reserved_nano_usd, "200000");
        await service.releaseAiCost(reserving.requestId);
      }
      globalThis.__costFixture.period = periods[11];
      const delayed = make(); await service.reserveAiCost(delayed); await dispatch.acquireAiDispatch(claimFor(delayed));
      await budget(periods[12], "1000000", "1000000", "1000000");
      const [otherPeriodBefore] = await direct.execute("SELECT area,spent_nano_usd,reserved_nano_usd FROM ai_budget_periods WHERE period_key=? ORDER BY area", [periods[12]]);
      globalThis.__costFixture.period = periods[12];
      const late = await settlement.settleAiCost({ ...claimFor(delayed), responseId: `res_${randomBytes(8).toString("hex")}`, responseModel: tag, usage });
      assert.equal(late.actualNanoUsd, "114000");
      const [otherPeriodAfter] = await direct.execute("SELECT area,spent_nano_usd,reserved_nano_usd FROM ai_budget_periods WHERE period_key=? ORDER BY area", [periods[12]]);
      assert.deepEqual(otherPeriodAfter, otherPeriodBefore);
      globalThis.__costFixture.period = periods[8];
      const fifth = make(); await service.reserveAiCost(fifth); await dispatch.acquireAiDispatch(claimFor(fifth));
      const excessive = await settlement.settleAiCost({ ...claimFor(fifth), responseId: `res_${randomBytes(8).toString("hex")}`, responseModel: tag, usage: { inputTokens: 400, cachedInputTokens: 0, outputTokens: 100, reasoningTokens: 0, totalTokens: 500 } });
      assert.equal(excessive.actualNanoUsd, "500000"); assert.equal(excessive.overrun, true);
      await assert.rejects(service.reserveAiCost(req("ORDER")), /COST_OVERRUN_REVIEW_REQUIRED/);
      console.log(JSON.stringify({ settlementConcurrent: "PASS", settlementRollback: "PASS", missingUsage: "PASS", overrun: "PASS", policy: "MOCKED" }));
    }
    console.log(JSON.stringify({ dispatchIndependentDbConcurrency: "PASS", claimReleaseRace: "PASS", dispatchRollback: "PASS", policy: "MOCKED" }));
  }
  }
  if(dailyIntegration) {
    globalThis.__costFixture.context={...globalThis.__costFixture.context,inputUsd:"1",outputUsd:"1",cachedInputUsd:"0.1",cacheStatus:"PRICED",chargesVerified:true};
    // Earlier independent monthly fixtures intentionally leave reservations open.
    // Remove only this run's synthetic rows before testing cross-period safety.
    await direct.execute("DELETE d FROM ai_dispatch_requests d JOIN ai_cost_reservations r ON r.request_id=d.request_id WHERE r.model_id=? AND r.actor_staff_id=?",[tag,staffId]);
    await direct.execute("DELETE FROM ai_cost_reservations WHERE model_id=? AND actor_staff_id=?",[tag,staffId]);
    const changeDaily = async value => direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?",[JSON.stringify({budget:value,revision:0}),dailyKey]);
    await budget(periods[25],"1000000","1000000","1000000");globalThis.__costFixture.period=periods[25];await changeDaily(null);
    const legacy=req("ORDER");await service.reserveAiCost(legacy);await changeDaily("1000000");
    await assert.rejects(service.reserveAiCost(req("ORDER")),/DAILY_COST_ORIGIN_UNCONFIRMED/);await service.releaseAiCost(legacy.requestId);
    for(const [index,dailyLimit,monthlyLimit] of [[13,"300000","1000000"],[14,"1000000","300000"],[15,"300000","300000"],[16,null,"300000"]]) {
      await budget(periods[index],monthlyLimit,"1000000","1000000");await changeDaily(dailyLimit);
      const outcomes=await race(periods[index],[req("ORDER"),req("TRANSLATION")]);
      if(outcomes.every(item=>item.status==="rejected")) throw new Error(`DAILY_RACE_${index}: ${outcomes.map(item=>String(item.reason)).join(" | ")}`);
      assert.equal(outcomes.filter(item=>item.status==="fulfilled").length,1);
      assert.equal(outcomes.filter(item=>item.status==="rejected" && /(?:DAILY_BUDGET_LIMIT|BUDGET_LIMIT)/.test(String(item.reason))).length,1);
      const [[count]]=await direct.execute("SELECT COUNT(*) AS n FROM ai_cost_reservations WHERE period_key=? AND model_id=?",[periods[index],tag]);assert.equal(Number(count.n),1);
      const [[total]]=await direct.execute("SELECT reserved_nano_usd FROM ai_budget_periods WHERE period_key=? AND area='GLOBAL'",[periods[index]]);assert.equal(total.reserved_nano_usd,"200000");
      if (dailyLimit!==null) assert.equal((BigInt(dailyLimit)-BigInt(total.reserved_nano_usd)).toString(),index===14?"800000":"100000");
      await service.releaseAiCost(outcomes.find(item=>item.status==="fulfilled").value.requestId);
    }
    await budget(periods[17],"1000000","1000000","1000000");await changeDaily("200000");globalThis.__costFixture.period=periods[17];
    const exact=req("ORDER");assert.equal((await service.reserveAiCost(exact)).maxNanoUsd,"200000");
    assert.equal((await service.reserveAiCost(exact)).duplicate,true);
    await assert.rejects(service.reserveAiCost(req("ORDER")),/DAILY_BUDGET_LIMIT/);
    await service.releaseAiCost(exact.requestId);
    await budget(periods[18],"1000000","1000000","1000000");await changeDaily("1000000");globalThis.__costFixture.period=periods[18];
    globalThis.__costFixture.snapshotFirst=true;
    await direct.beginTransaction();await direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?",[JSON.stringify({budget:"100000",revision:1}),dailyKey]);
    let done=false;const waiting=service.reserveAiCost(req("ORDER")).then(()=>({success:true}),error=>({success:false,error})).finally(()=>{done=true});
    await new Promise(resolve=>setTimeout(resolve,200));assert.equal(done,false);await direct.commit();
    const concurrent=await waiting;assert.equal(concurrent.success,false);assert.match(String(concurrent.error),/DAILY_BUDGET_LIMIT/);
    globalThis.__costFixture.snapshotFirst=false;
    await budget(periods[19],"1000000","1000000","1000000");globalThis.__costFixture.period=periods[19];
    await direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?",["invalid-json",dailyKey]);
    await assert.rejects(service.reserveAiCost(req("ORDER")),/DAILY_BUDGET_UNAVAILABLE/);
    await changeDaily(null);
    for(const [index,kind] of [[20,"day"],[21,"month"]]) {
      await budget(periods[index],"1000000","1000000","1000000");globalThis.__costFixture.period=periods[index];
      await direct.beginTransaction();await direct.execute("SELECT period_key FROM ai_budget_periods WHERE period_key=? AND area='GLOBAL' FOR UPDATE",[periods[index]]);
      let done=false;const pending=service.reserveAiCost(req("ORDER")).then(()=>({success:true}),error=>({success:false,error})).finally(()=>{done=true});
      await new Promise(resolve=>setTimeout(resolve,200));assert.equal(done,false);
      if(kind==="day") globalThis.__costFixture.forceNextDay=true; else globalThis.__costFixture.period=periods[0];
      await direct.commit();const result=await pending;assert.equal(result.success,false);assert.match(String(result.error),/BUDGET_PERIOD_CHANGED/);
      globalThis.__costFixture.forceNextDay=false;
      const [[count]]=await direct.execute("SELECT COUNT(*) n FROM ai_cost_reservations WHERE period_key=? AND model_id=?",[periods[index],tag]);assert.equal(Number(count.n),0);
    }
    await budget(periods[22],"1000000","1000000","1000000");globalThis.__costFixture.period=periods[22];await changeDaily("1000000");
    for(const failure of ["afterInsert","afterFirstUpdate","afterSecondUpdate"]) {
      const candidate=req("ORDER");globalThis.__costFixture.fail=failure;
      await assert.rejects(service.reserveAiCost(candidate),/TEST_FAILURE_AFTER_/);globalThis.__costFixture.fail=null;
      const [[row]]=await direct.execute("SELECT COUNT(*) n FROM ai_cost_reservations WHERE request_id=?",[candidate.requestId]);assert.equal(Number(row.n),0);
      const [totals]=await direct.execute("SELECT reserved_nano_usd FROM ai_budget_periods WHERE period_key=?",[periods[22]]);assert.ok(totals.every(item=>item.reserved_nano_usd==="0"));
    }
    await budget(periods[23],"1000000","1000000","1000000");globalThis.__costFixture.period=periods[23];await changeDaily("300000");
    const dailyDispatch=await import("../src/lib/ai-dispatch-claim.ts"), dailySettlement=await import("../src/lib/ai-cost-settlement.ts"), dailyFingerprint=await import("../src/lib/ai-dispatch-fingerprint.ts");
    const pending={...req("ORDER"),dispatch:{subjectHash:"a".repeat(64),idempotencyHash:randomBytes(32).toString("hex"),requestDigest:"c".repeat(64)}};
    const bound=dailyFingerprint.dispatchBinding({...pending.dispatch,purpose:pending.purpose,modelId:tag,priceVersion,inputTokenBound:100,outputTokenBound:100});
    await service.reserveAiCost(pending);const identity={requestId:pending.requestId,subjectHash:bound.subjectHash,fingerprint:bound.fingerprint,purpose:pending.purpose,actorStaffId:staffId};
    assert.equal((await dailyDispatch.acquireAiDispatch(identity)).acquired,true);
    const settled=await dailySettlement.settleAiCost({...identity,responseId:`res_${randomBytes(8).toString("hex")}`,responseModel:tag,usage:{inputTokens:100,cachedInputTokens:40,outputTokens:50,reasoningTokens:10,totalTokens:150}});
    assert.equal(settled.actualNanoUsd,"114000");await assert.rejects(service.reserveAiCost(req("ORDER")),/DAILY_BUDGET_LIMIT/);
    await changeDaily("314000");const afterSettlement=req("ORDER");await service.reserveAiCost(afterSettlement);await service.releaseAiCost(afterSettlement.requestId);
    await budget(periods[24],"1000000","1000000","1000000");globalThis.__costFixture.period=periods[24];await changeDaily("100000");
    const {executeStandardMock}=await import("../src/lib/ai-execution.ts");let sends=0;
    const execution={...req("ORDER"),subjectHash:"a".repeat(64),idempotencyHash:randomBytes(32).toString("hex"),payload:{message:"synthetic"}};
    const provider=async()=>{sends++;return {responseId:`res_${randomBytes(8).toString("hex")}`,responseModel:tag,usage:{inputTokens:100,cachedInputTokens:40,outputTokens:50,reasoningTokens:10,totalTokens:150},completionStatus:"completed"};};
    await assert.rejects(executeStandardMock(execution,provider,async()=>{}),/DAILY_BUDGET_LIMIT/);assert.equal(sends,0);
    await changeDaily("1000000");assert.equal((await executeStandardMock(execution,provider,async()=>{})).status,"SETTLED");assert.equal(sends,1);
    const [[clock]]=await direct.query("SELECT TIMESTAMPDIFF(MINUTE,UTC_TIMESTAMP(),NOW()) AS offset_minutes");
    await direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?",[JSON.stringify({version:1,period:periods[13],offset:Number(clock.offset_minutes)===0?540:0}),`${dailyKey}_origin`]);
    await assert.rejects(service.reserveAiCost(req("ORDER")),/DAILY_COST_ORIGIN_UNCONFIRMED/);
    if(process.env.AI_BOUNDARY_INTEGRATION==="1") {
      const offset=Number(clock.offset_minutes);
      await direct.execute("UPDATE system_settings SET setting_value=? WHERE setting_key=?",[JSON.stringify({version:1,period:periods[13],offset}),`${dailyKey}_origin`]);
      const {seoulBudgetDay,seoulBudgetPeriod}=await import("../src/lib/ai-cost-reservation-model.ts");
      const now=new Date(), today=seoulBudgetDay(now), thisMonth=seoulBudgetPeriod(now);
      const previousDayTime=new Date(Date.parse(today.startsAtUtc)-60000), previousMonthTime=new Date(Date.parse(thisMonth.startsAtUtc)-60000);
      const asWall=date=>new Date(date.getTime()+offset*60000).toISOString().slice(0,19).replace("T"," ");
      const dailyView=(date)=>db.transaction(tx=>globalThis.__dailyCostTest.getAiDailyCostInTransaction(tx,date));
      const makePending=()=>({...req("ORDER"),dispatch:{subjectHash:"a".repeat(64),idempotencyHash:randomBytes(32).toString("hex"),requestDigest:"c".repeat(64)}});
      const pendingIdentity=value=>{const binding=dailyFingerprint.dispatchBinding({...value.dispatch,purpose:value.purpose,modelId:tag,priceVersion,inputTokenBound:100,outputTokenBound:100});return {requestId:value.requestId,subjectHash:binding.subjectHash,fingerprint:binding.fingerprint,purpose:value.purpose,actorStaffId:staffId};};
      const shiftCreated=async(value,date)=>direct.execute("UPDATE ai_cost_reservations SET created_at=? WHERE request_id=? AND model_id=? AND actor_staff_id=?",[asWall(date),value.requestId,tag,staffId]);
      const usage={inputTokens:50,cachedInputTokens:0,outputTokens:0,reasoningTokens:0,totalTokens:50};
      await budget(periods[26],"1000000","1000000","1000000");globalThis.__costFixture.period=periods[26];await changeDaily("1000000");
      const unsent=req("ORDER");await service.reserveAiCost(unsent);await shiftCreated(unsent,previousDayTime);
      await assert.rejects(service.reserveAiCost(req("ORDER")),/PRIOR_PERIOD_RESERVATION_UNSETTLED/);
      await service.releaseAiCost(unsent.requestId);
      const dayPending=makePending();await service.reserveAiCost(dayPending);const dayIdentity=pendingIdentity(dayPending);await dailyDispatch.acquireAiDispatch(dayIdentity);await shiftCreated(dayPending,previousDayTime);
      await assert.rejects(service.releaseAiCost(dayPending.requestId),/TRANSPORT_UNCERTAIN/);
      await assert.rejects(service.reserveAiCost(req("ORDER")),/PRIOR_PERIOD_RESERVATION_UNSETTLED/);
      assert.equal((await dailyView(previousDayTime)).reserved,"200000");
      const daySettlement={...dayIdentity,responseId:`res_${randomBytes(8).toString("hex")}`,responseModel:tag,usage};
      await direct.beginTransaction();await direct.execute("SELECT period_key FROM ai_budget_periods WHERE period_key=? AND area='GLOBAL' FOR UPDATE",[periods[26]]);
      let finished=0;const nextDay=req("ORDER");const dayRace=Promise.allSettled([dailySettlement.settleAiCost(daySettlement).finally(()=>finished++),service.reserveAiCost(nextDay).finally(()=>finished++)]);
      await new Promise(resolve=>setTimeout(resolve,200));assert.equal(finished,0);await direct.commit();
      const [daySettled,dayReserved]=await dayRace;assert.equal(daySettled.status,"fulfilled");assert.equal(daySettled.value.actualNanoUsd,"50000");
      if(dayReserved.status==="rejected"){assert.match(String(dayReserved.reason),/PRIOR_PERIOD_RESERVATION_UNSETTLED/);await service.reserveAiCost(nextDay);}else assert.equal(dayReserved.status,"fulfilled");
      assert.equal((await dailySettlement.settleAiCost(daySettlement)).duplicate,true);
      assert.equal((await dailyView(previousDayTime)).spent,"50000");assert.equal((await dailyView(now)).reserved,"200000");
      await service.releaseAiCost(nextDay.requestId);const previousDay=await dailyView(previousDayTime), currentDay=await dailyView(now);
      assert.deepEqual([previousDay.spent,previousDay.reserved,currentDay.spent,currentDay.reserved],["50000","0","0","0"]);
      await budget(periods[27],"1000000","1000000","1000000");globalThis.__costFixture.period=periods[27];
      const monthPending=makePending();await service.reserveAiCost(monthPending);const monthIdentity=pendingIdentity(monthPending);await dailyDispatch.acquireAiDispatch(monthIdentity);await shiftCreated(monthPending,previousMonthTime);
      await budget(periods[28],"1000000","1000000","1000000");globalThis.__costFixture.period=periods[28];
      await assert.rejects(service.reserveAiCost(req("ORDER")),/PRIOR_PERIOD_RESERVATION_UNSETTLED/);
      const monthSettlement={...monthIdentity,responseId:`res_${randomBytes(8).toString("hex")}`,responseModel:tag,usage};
      const [late,newAttempt]=await Promise.allSettled([dailySettlement.settleAiCost(monthSettlement),service.reserveAiCost(req("ORDER"))]);
      if(late.status==="rejected") throw new Error(`MONTH_RACE_SETTLEMENT: ${String(late.reason)} ${String(late.reason?.cause??"")}`);
      assert.equal(late.status,"fulfilled");assert.equal(late.value.actualNanoUsd,"50000");
      if(newAttempt.status==="rejected")assert.match(String(newAttempt.reason),/PRIOR_PERIOD_RESERVATION_UNSETTLED/);else await service.releaseAiCost(newAttempt.value.requestId);
      const [[oldTotal]]=await direct.execute("SELECT spent_nano_usd,reserved_nano_usd FROM ai_budget_periods WHERE period_key=? AND area='GLOBAL'",[periods[27]]);
      const [[newTotal]]=await direct.execute("SELECT spent_nano_usd,reserved_nano_usd FROM ai_budget_periods WHERE period_key=? AND area='GLOBAL'",[periods[28]]);
      assert.deepEqual([oldTotal.spent_nano_usd,oldTotal.reserved_nano_usd,newTotal.spent_nano_usd,newTotal.reserved_nano_usd],["50000","0","0","0"]);
      const afterMonth=req("ORDER");await service.reserveAiCost(afterMonth);await service.releaseAiCost(afterMonth.requestId);
      console.log(JSON.stringify({priorDayRelease:"PASS",dayDelayedSettlement:"PASS",daySettlementReservationRace:"PASS",monthDelayedSettlement:"PASS",monthSettlementReservationRace:"PASS",policy:"MOCKED"}));
    }
    console.log(JSON.stringify({dailyMonthlyIndependentDbConcurrency:"PASS",duplicate:"PASS",exactLimit:"PASS",revisionRaceFreshRead:"PASS",unavailable:"PASS",dayMonthLockWait:"PASS",rollback:"PASS",settlementAndRelease:"PASS",mockProviderGuard:"PASS",unverifiedOrigin:"PASS",policy:"MOCKED"}));
  }
  console.log(JSON.stringify({ database: server.name, version: server.version, account: server.account, isolation: server.isolation_level, policy: "MOCKED", adminCustomerGlobalRaces: "PASS", duplicateRelease: "PASS", transactionRollback: "PASS", precision: "PASS" }));
} finally {
  await direct.rollback();
  if (staffId) {
    if(dailyIntegration) await direct.execute("DELETE FROM system_settings WHERE setting_key IN (?,?)",[dailyKey,`${dailyKey}_origin`]);
    if (dispatchTest || dailyIntegration) await direct.execute("DELETE d FROM ai_dispatch_requests d JOIN ai_cost_reservations r ON r.request_id=d.request_id WHERE r.model_id=? AND r.actor_staff_id=?", [tag, staffId]);
    await direct.execute("DELETE FROM ai_cost_reservations WHERE model_id=? AND actor_staff_id=?", [tag, staffId]);
    await direct.query(`DELETE FROM ai_budget_periods WHERE updated_by_staff_id=? AND period_key IN (${periods.map(() => "?").join(",")})`, [staffId, ...periods]);
    if (priceVersion) await direct.execute("DELETE FROM ai_model_prices WHERE price_version=? AND model_id=?", [priceVersion, tag]);
    await direct.execute("DELETE FROM ai_models WHERE model_id=?", [tag]);
    await direct.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
    const [[remaining]] = await direct.execute("SELECT (SELECT COUNT(*) FROM ai_cost_reservations WHERE model_id=?) reservations, (SELECT COUNT(*) FROM ai_models WHERE model_id=?) models, (SELECT COUNT(*) FROM staff WHERE staff_code=?) staff", [tag, tag, tag]);
    assert.ok(Object.values(remaining).every(value => Number(value) === 0));
    assert.deepEqual(await snapshot(), baseline);
    console.log(JSON.stringify({ syntheticRemaining: 0, protectedHashes: "MATCH" }));
  }
  delete globalThis.__costFixture;
  delete globalThis.__costActualDb;
  if (pool) await pool.end();
  await direct.end();
}
