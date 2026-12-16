import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { getTableConfig } from "drizzle-orm/mysql-core";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.NODE_ENV, "test"); assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const cfg = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 };
const direct = await mysql.createConnection(cfg), tag = `EXEC_TEST_${randomBytes(8).toString("hex")}`;
const year = 9000 + randomBytes(2).readUInt16BE(0) % 900;
const periods = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
const protectedTables = ["ai_models", "ai_model_prices", "ai_model_price_reviews", "ai_model_safety_policy", "ai_batch_prices", "ai_batch_current_prices", "ai_budget_periods", "ai_cost_reservations", "ai_dispatch_requests", "system_settings", "staff", "audit_logs", "menus", "menu_translations", "menu_localization_sources", "menu_localization_entries", "ai_knowledge_entries", "ai_knowledge_localization_sources", "ai_knowledge_localization_entries"];
let baseline, pool, otherPool, staffId, priceVersion;
async function snapshot() {
  const result = {};
  for (const table of protectedTables) { const [rows] = await direct.query(`SELECT * FROM \`${table}\``); result[table] = { count: rows.length, hash: createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex") }; }
  return result;
}
async function budget(period) {
  await direct.execute("INSERT INTO ai_budget_periods(period_key,area,budget_nano_usd,request_cap_nano_usd,updated_by_staff_id) VALUES (?,'GLOBAL',2000000,2000000,?),(?,'ADMIN',2000000,2000000,?),(?,'CUSTOMER',2000000,2000000,?)", [period, staffId, period, staffId, period, staffId]);
}
try {
  const [[server]] = await direct.query("SELECT DATABASE() name,VERSION() version,@@tx_isolation isolation_level"); assert.equal(server.name, "TDK_POS_TEST");
  baseline = await snapshot();
  const [used] = await direct.query(`SELECT period_key FROM ai_budget_periods WHERE period_key IN (${periods.map(() => "?").join(",")})`, periods); assert.equal(used.length, 0);
  const conn = await import("../src/db/index.ts"), schema = await import("../src/db/schema.ts"); pool = conn.pool;
  assert.equal((await pool.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  for (const table of [schema.aiBudgetPeriods, schema.aiCostReservations, schema.aiDispatchRequests]) {
    const expected = getTableConfig(table), [columns] = await direct.execute("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION", [expected.name]);
    assert.deepEqual(columns.map(row => row.COLUMN_NAME).sort(), expected.columns.map(column => column.name).sort());
    for (const col of expected.columns) { const actual = columns.find(row => row.COLUMN_NAME === col.name); const normalize = s => s.toLowerCase().replace(/ character set .*$/, "").replace(/\b(bigint|int|tinyint)\(\d+\)/g, "$1"); assert.equal(normalize(actual.COLUMN_TYPE), normalize(col.getSQLType()), col.name); assert.equal(actual.IS_NULLABLE === "NO", col.notNull || col.primary); }
  }
  globalThis.__costActualDb = conn.db;
  const [staff] = await conn.db.insert(schema.staff).values({ staffCode: tag, name: tag, role: "MANAGER", isActive: 0, adminEnabled: 0 }).$returningId(); staffId = staff.staffId;
  await conn.db.insert(schema.aiModels).values({ modelId: tag, displayName: tag, createdByStaffId: staffId, updatedByStaffId: staffId });
  const [price] = await conn.db.insert(schema.aiModelPrices).values({ modelId: tag, inputUsd: "1", cachedInputUsd: "0.1", outputUsd: "1", cacheStatus: "PRICED", serviceTier: "default", conditionsText: "synthetic", sourceUrl: "https://example.invalid", verifiedAt: new Date("2026-01-01T00:00:00Z"), effectiveFrom: new Date("2026-01-01T00:00:00Z"), boundedRatesVerified: 1, approvalStatus: "APPROVED", approvedByStaffId: staffId, approvedAt: new Date("2026-01-01T00:00:00Z") }).$returningId(); priceVersion = price.priceVersion;
  globalThis.__costFixture = { period: periods[0], fail: null, context: { modelId: tag, outputTokenBound: 100, keyGeneration: 1, priceVersion, modelRevision: 0, inputUsd: "1", cachedInputUsd: "0.1", cacheWrite30mUsd: "1.25", cacheWriteCondition: "STANDARD_30M", outputUsd: "1", cacheStatus: "PRICED", chargesVerified: true } };
  const { executeStandardMock: execute } = await import("../src/lib/ai-execution.ts");
  const { reserveAiCost, releaseAiCost } = await import("../src/lib/ai-cost-reservation.ts");
  const { acquireAiDispatch } = await import("../src/lib/ai-dispatch-claim.ts");
  const policy = async () => {};
  const make = purpose => ({ requestId: randomUUID(), purpose, actorStaffId: staffId, inputTokenBound: 100, subjectHash: "a".repeat(64), idempotencyHash: randomBytes(32).toString("hex"), payload: { text: "synthetic" } });
  const usage = { inputTokens: 100, cachedInputTokens: 40, cacheWrite30mTokens: 0, cacheWrite12hTokens: 0, outputTokens: 50, reasoningTokens: 10, totalTokens: 150 };
  function provider(mode = "ok") {
    let count = 0;
    const fn = async () => {
      count++;
      if (mode === "lost") throw new Error("SYNTHETIC_RESPONSE_LOSS");
      if (mode === "settlementFail") globalThis.__costFixture.fail = "settlementAfterFirstUpdate";
      if (mode === "cacheFail") globalThis.__costFixture.fail = "settlementAfterFirstUpdate";
      if (/^settlementFail[234]$/.test(mode)) globalThis.__costFixture.fail = `settlementAfter${mode.slice(-1)}`;
      if (mode === "settlementCommitLost") globalThis.__costFixture.fail = "settlementAfterCommit";
      if (mode === "evidenceFail") globalThis.__costFixture.fail = "evidenceBeforeUpdate";
      const actual = mode === "missing" ? null : mode === "missingInput" ? { ...usage, inputTokens: undefined } : mode === "missingOutput" ? { ...usage, outputTokens: undefined } : mode === "invalid" ? { ...usage, cachedInputTokens: 101 } : mode === "badReason" ? { ...usage, reasoningTokens: 51 } : mode === "cacheFail" ? { ...usage, cacheWrite30mTokens: 20 } : mode === "cacheMissing" ? { ...usage, cacheWrite30mTokens: undefined } : mode === "cache12h" ? { ...usage, cacheWrite12hTokens: 1 } : mode === "overrun" ? { inputTokens: 400, cachedInputTokens: 0, outputTokens: 100, reasoningTokens: 0, totalTokens: 500 } : usage;
      return { responseId: `res_${randomBytes(10).toString("hex")}`, responseModel: mode === "wrongModel" ? "other" : tag, usage: actual, completionStatus: mode === "incomplete" ? "incomplete" : "completed", generatedResult: "synthetic" };
    };
    return { fn, count: () => count };
  }
  async function rows(id) {
    const [[row]] = await direct.execute("SELECT r.status,r.transport_state,r.max_nano_usd,r.price_version,r.cache_write_30m_usd,r.cache_write_condition,d.state,d.fingerprint,d.response_id,d.response_model,d.input_tokens,d.cached_input_tokens,d.cache_write_30m_tokens,d.cache_write_12h_tokens,d.output_tokens,d.reasoning_tokens,d.total_tokens,d.received_at,d.settlement_fingerprint,d.actual_nano_usd,d.reservation_overrun,d.uncertainty_code FROM ai_cost_reservations r JOIN ai_dispatch_requests d ON d.request_id=r.request_id WHERE r.request_id=?", [id]); return row;
  }
  for (const [i, purpose] of ["ORDER", "ADMIN_TRANSLATION"].entries()) {
    const period = periods[i]; await budget(period); globalThis.__costFixture.period = period;
    const req = make(purpose), mock = provider(), result = await execute(req, mock.fn, policy); assert.equal(result.status, "SETTLED"); assert.equal(mock.count(), 1);
    const row = await rows(req.requestId); assert.equal(row.status, "SETTLED"); assert.equal(row.state, "SETTLED"); assert.equal(row.actual_nano_usd, "114000"); assert.equal(Number(row.price_version), priceVersion);
    assert.deepEqual([row.input_tokens, row.cached_input_tokens, row.output_tokens, row.reasoning_tokens, Number(row.total_tokens)], [100, 40, 50, 10, 150]); assert.ok(row.received_at && /^[a-f0-9]{64}$/.test(row.settlement_fingerprint));
    const [bs] = await direct.execute("SELECT area,spent_nano_usd,reserved_nano_usd FROM ai_budget_periods WHERE period_key=?", [period]);
    assert.equal(bs.find(x => x.area === "GLOBAL").spent_nano_usd, "114000"); assert.equal(bs.find(x => x.area === (i ? "ADMIN" : "CUSTOMER")).spent_nano_usd, "114000");
    assert.equal(bs.find(x => x.area === (i ? "CUSTOMER" : "ADMIN")).spent_nano_usd, "0"); assert.ok(bs.every(x => x.reserved_nano_usd === "0"));
    assert.equal((await execute(req, mock.fn, policy)).state, "SETTLED"); assert.equal(mock.count(), 1);
    await assert.rejects(execute({ ...req, payload: { text: "different" } }, mock.fn, policy), /EXECUTION_CONFLICT/);
    await assert.rejects(execute({ ...req, payload: { text: "synthetic", model: "other" } }, mock.fn, policy), /EXECUTION_CONFLICT/);
    await assert.rejects(execute({ ...req, subjectHash: "b".repeat(64) }, mock.fn, policy), /NOT_FOUND_OR_DENIED/);
    await assert.rejects(execute({ ...req, purpose: purpose === "ORDER" ? "ADMIN_TRANSLATION" : "ORDER" }, mock.fn, policy), /NOT_FOUND_OR_DENIED/);
  }
  const truncated = make("ADMIN_TRANSLATION"), truncatedProvider = provider("incomplete");
  const truncatedResult = await execute(truncated, truncatedProvider.fn, policy);
  assert.equal(truncatedResult.status, "SETTLED"); assert.equal(truncatedResult.resultStatus, "incomplete"); assert.equal(truncatedResult.generatedResult, null);
  assert.equal((await rows(truncated.requestId)).actual_nano_usd, "114000"); assert.equal(truncatedProvider.count(), 1);
  for (let i = 0; i < 3; i++) {
    const period = periods[i + 2]; await budget(period); globalThis.__costFixture.period = period;
    const req = make("ORDER"), mock = provider(), threadIds = new Set(), original = pool.getConnection.bind(pool);
    pool.getConnection = async (...args) => { const c = await original(...args); threadIds.add(c.threadId); return c; };
    await direct.beginTransaction(); await direct.execute("SELECT period_key FROM ai_budget_periods WHERE period_key=? AND area='GLOBAL' FOR UPDATE", [period]);
    let completed = 0;
    const jobs = [execute(req, mock.fn, policy), execute(req, mock.fn, policy)].map(job => job.finally(() => { completed++; }));
    const results = Promise.allSettled(jobs); await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(completed, 0); assert.ok(threadIds.size >= 2, "Expected two independent application DB connections");
    await direct.commit(); const settled = await results; pool.getConnection = original;
    assert.ok(settled.every(x => x.status === "fulfilled"), JSON.stringify(settled)); assert.equal(mock.count(), 1);
    const row = await rows(req.requestId); assert.equal(row.state, "SETTLED"); assert.equal(row.actual_nano_usd, "114000");
    const [[n]] = await direct.execute("SELECT COUNT(*) n FROM ai_cost_reservations WHERE request_id=?", [req.requestId]); assert.equal(n.n, 1);
  }
  const recoveryPeriod = periods[5]; await budget(recoveryPeriod); globalThis.__costFixture.period = recoveryPeriod;
  const recovery = make("ORDER"), recoveryProvider = provider("settlementFail");
  const pending = await execute(recovery, recoveryProvider.fn, policy); assert.equal(pending.state, "RESPONSE_RECEIVED");
  const beforeRecovery = await rows(recovery.requestId); assert.equal(beforeRecovery.status, "RESERVED"); assert.equal(beforeRecovery.state, "RESPONSE_RECEIVED"); assert.equal(beforeRecovery.actual_nano_usd, null); assert.equal(beforeRecovery.input_tokens, 100);
  globalThis.__costFixture.fail = null;
  const { saveAiEvidence } = await import("../src/lib/ai-execution-evidence.ts"), { canonicalRequestDigest } = await import("../src/lib/ai-dispatch-fingerprint.ts");
  const identity = { ...recovery, requestDigest: canonicalRequestDigest(recovery.payload) };
  await assert.rejects(saveAiEvidence(identity, beforeRecovery.fingerprint, { responseId: beforeRecovery.response_id, responseModel: tag, usage }), /EVIDENCE_STATE_INVALID/);
  await assert.rejects(saveAiEvidence(identity, beforeRecovery.fingerprint, { responseId: "different_response", responseModel: tag, usage: { ...usage, inputTokens: 101 } }), /EVIDENCE_STATE_INVALID/);
  assert.equal((await rows(recovery.requestId)).settlement_fingerprint, beforeRecovery.settlement_fingerprint);
  otherPool = mysql.createPool({ ...cfg, waitForConnections: true, connectionLimit: 4, queueLimit: 0 });
  assert.equal((await otherPool.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  globalThis.__costActualDb = drizzle({ client: otherPool });
  const { executeStandardMock: recovered } = await import("../src/lib/ai-execution.ts?new_instance=recovery");
  const cacheReq = make("ADMIN_TRANSLATION"), cacheProvider = provider("cacheFail");
  assert.equal((await recovered(cacheReq, cacheProvider.fn, policy)).state, "RESPONSE_RECEIVED");
  const cachePending = await rows(cacheReq.requestId);
  assert.equal(cachePending.status, "RESERVED"); assert.equal(cachePending.cache_write_30m_usd, "1.25000000000"); assert.equal(cachePending.cache_write_condition, "STANDARD_30M");
  assert.equal(cachePending.cache_write_30m_tokens, 20); assert.equal(cachePending.cache_write_12h_tokens, 0); assert.equal(cachePending.max_nano_usd, "225000");
  globalThis.__costFixture.fail = null;
  const cacheRecovered = await recovered(cacheReq, cacheProvider.fn, policy);
  assert.equal(cacheRecovered.status, "SETTLED"); assert.equal(cacheRecovered.actualNanoUsd, "119000"); assert.equal(cacheProvider.count(), 1);
  assert.equal((await recovered(cacheReq, cacheProvider.fn, policy)).state, "SETTLED"); assert.equal(cacheProvider.count(), 1);
  for (const mode of ["cacheMissing", "cache12h"]) {
    const request = make("ADMIN_TRANSLATION"), mock = provider(mode);
    assert.equal((await recovered(request, mock.fn, policy)).state, "UNKNOWN");
    const row = await rows(request.requestId); assert.equal(row.status, "RESERVED"); assert.equal(row.transport_state, "UNKNOWN"); assert.equal(row.actual_nano_usd, null);
    await assert.rejects(releaseAiCost(request.requestId), /TRANSPORT_UNCERTAIN/);
    await recovered(request, mock.fn, policy); assert.equal(mock.count(), 1);
  }
  await direct.beginTransaction(); await direct.execute("SELECT period_key FROM ai_budget_periods WHERE period_key=? AND area='GLOBAL' FOR UPDATE", [recoveryPeriod]);
  let recoveryFinished = 0;
  const recoveryRace = Promise.allSettled([recovered(recovery, recoveryProvider.fn, policy).finally(() => { recoveryFinished++; }), releaseAiCost(recovery.requestId).finally(() => { recoveryFinished++; })]);
  await new Promise(resolve => setTimeout(resolve, 200)); assert.equal(recoveryFinished, 0); await direct.commit();
  const [recoveredResult, releaseResult] = await recoveryRace;
  assert.equal(recoveredResult.status, "fulfilled"); assert.equal(recoveredResult.value.status, "SETTLED"); assert.equal(releaseResult.status, "rejected"); assert.match(String(releaseResult.reason), /TRANSPORT_UNCERTAIN/); assert.equal(recoveryProvider.count(), 1);
  const afterRecovery = await rows(recovery.requestId); assert.equal(afterRecovery.actual_nano_usd, "114000"); assert.equal(afterRecovery.response_id, beforeRecovery.response_id);
  for (const n of [2, 3, 4]) {
    const req = make("ORDER"), mock = provider(`settlementFail${n}`);
    const [beforeBudget] = await direct.execute("SELECT area,reserved_nano_usd,spent_nano_usd FROM ai_budget_periods WHERE period_key=? ORDER BY area", [recoveryPeriod]);
    const result = await recovered(req, mock.fn, policy); assert.equal(result.state, "RESPONSE_RECEIVED");
    const failed = await rows(req.requestId); assert.equal(failed.status, "RESERVED"); assert.equal(failed.state, "RESPONSE_RECEIVED"); assert.equal(failed.actual_nano_usd, null);
    const [afterBudget] = await direct.execute("SELECT area,reserved_nano_usd,spent_nano_usd FROM ai_budget_periods WHERE period_key=? ORDER BY area", [recoveryPeriod]);
    for (const prior of beforeBudget) { const after = afterBudget.find(x => x.area === prior.area); assert.equal(after.spent_nano_usd, prior.spent_nano_usd); assert.equal(BigInt(after.reserved_nano_usd), BigInt(prior.reserved_nano_usd) + (prior.area === "GLOBAL" || prior.area === "CUSTOMER" ? 200000n : 0n)); }
    globalThis.__costFixture.fail = null;
    const done = await recovered(req, mock.fn, policy); assert.equal(done.status, "SETTLED"); assert.equal(mock.count(), 1);
  }
  const processReq = make("ORDER"), processProvider = provider("settlementFail");
  assert.equal((await recovered(processReq, processProvider.fn, policy)).state, "RESPONSE_RECEIVED"); globalThis.__costFixture.fail = null;
  const worker = fork(fileURLToPath(new URL("./ai-execution-recovery-worker.mjs", import.meta.url)), [], { cwd: process.cwd(), env: { ...process.env, NODE_ENV: "test" }, execArgv: ["--conditions=react-server", "--experimental-loader", "./tests/ai-cost-reservation-db-loader.mjs"], stdio: ["ignore", "ignore", "ignore", "ipc"] });
  const workerExit = new Promise(resolve => worker.once("exit", code => resolve(code)));
  const workerResult = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { worker.kill(); reject(new Error("WORKER_TIMEOUT")); }, 15000);
    worker.once("error", error => { clearTimeout(timer); reject(error); });
    worker.once("message", message => { clearTimeout(timer); resolve(message); });
    worker.send({ request: processReq, fixture: structuredClone(globalThis.__costFixture) });
  });
  assert.equal(workerResult.status, "SETTLED"); assert.equal(workerResult.actualNanoUsd, "114000"); assert.equal(workerResult.providerCalls, 0); assert.equal(processProvider.count(), 1);
  assert.equal(await workerExit, 0);
  assert.equal((await rows(processReq.requestId)).state, "SETTLED");
  const interruptedPeriod = periods[6]; await budget(interruptedPeriod); globalThis.__costFixture.period = interruptedPeriod;
  const interrupted = make("ORDER"), interruptedIdentity = { ...interrupted, requestDigest: canonicalRequestDigest(interrupted.payload) };
  await reserveAiCost({ requestId: interrupted.requestId, purpose: interrupted.purpose, actorStaffId: interrupted.actorStaffId, inputTokenBound: interrupted.inputTokenBound, dispatch: { subjectHash: interrupted.subjectHash, idempotencyHash: interrupted.idempotencyHash, requestDigest: interruptedIdentity.requestDigest } });
  const { readAiExecution } = await import("../src/lib/ai-execution-evidence.ts"), interruptedState = await readAiExecution(interruptedIdentity);
  assert.equal((await acquireAiDispatch({ requestId: interrupted.requestId, purpose: interrupted.purpose, actorStaffId: interrupted.actorStaffId, subjectHash: interrupted.subjectHash, fingerprint: interruptedState.fingerprint })).acquired, true);
  const interruptedProvider = provider(); assert.equal((await recovered(interrupted, interruptedProvider.fn, policy)).state, "DISPATCHING"); assert.equal(interruptedProvider.count(), 0);
  await assert.rejects(releaseAiCost(interrupted.requestId), /TRANSPORT_UNCERTAIN/);
  for (const [i, mode] of ["lost", "missing", "missingInput", "missingOutput", "invalid", "badReason", "wrongModel", "evidenceFail", "unverified"].entries()) {
    const period = periods[6 + Math.floor(i / 2)];
    if (i > 0 && i % 2 === 0) await budget(period);
    globalThis.__costFixture.period = period; globalThis.__costFixture.fail = null;
    const req = make("ORDER"), mock = provider(mode); if (mode === "unverified") globalThis.__costFixture.context.chargesVerified = false;
    if (mode === "unverified") {
      await assert.rejects(recovered(req, mock.fn, policy), /DISPATCH_POLICY_CHANGED/);
      globalThis.__costFixture.context.chargesVerified = true;
      const row = await rows(req.requestId); assert.equal(row.status, "RESERVED"); assert.equal(row.transport_state, "NOT_SENT"); assert.equal(row.state, "RESERVED"); assert.equal(mock.count(), 0);
      continue;
    }
    const result = await recovered(req, mock.fn, policy); assert.equal(result.state, "UNKNOWN"); globalThis.__costFixture.context.chargesVerified = true;
    globalThis.__costFixture.fail = null;
    const row = await rows(req.requestId); assert.equal(row.status, "RESERVED"); assert.equal(row.transport_state, "UNKNOWN"); assert.ok(["UNKNOWN", "DISPATCHING"].includes(row.state)); assert.equal(row.actual_nano_usd, null);
    await assert.rejects(releaseAiCost(req.requestId), /TRANSPORT_UNCERTAIN/); await recovered(req, mock.fn, policy); assert.equal(mock.count(), 1);
  }
  const lostPeriod = periods[11]; await budget(lostPeriod); globalThis.__costFixture.period = lostPeriod;
  const commitLost = make("ORDER"), commitProvider = provider("settlementCommitLost");
  assert.equal((await recovered(commitLost, commitProvider.fn, policy)).state, "RESPONSE_RECEIVED"); globalThis.__costFixture.fail = null;
  assert.equal((await rows(commitLost.requestId)).state, "SETTLED");
  assert.equal((await recovered(commitLost, commitProvider.fn, policy)).state, "SETTLED"); assert.equal(commitProvider.count(), 1);
  const overrunReq = make("ORDER"), overrunProvider = provider("overrun"), overrun = await recovered(overrunReq, overrunProvider.fn, policy);
  assert.equal(overrun.actualNanoUsd, "500000"); assert.equal(overrun.overrun, true); assert.equal((await rows(overrunReq.requestId)).reservation_overrun, 1);
  await assert.rejects(recovered(make("ORDER"), provider().fn, policy), /COST_OVERRUN_REVIEW_REQUIRED/);
  console.log(JSON.stringify({ database: server.name, version: server.version, isolation: server.isolation_level, policyAndAuth: "MOCKED", normalCustomerAndAdmin: "PASS", separateDbConnectionRaces: 3, evidenceRecoveryNewPool: "PASS", unknownAndRollback: "PASS", commitResponseLoss: "PASS", overrun: "PASS", externalRequests: 0, separateProcess: "PASS" }));
} finally {
  await direct.rollback();
  if (staffId) {
    await direct.execute("DELETE d FROM ai_dispatch_requests d JOIN ai_cost_reservations r ON r.request_id=d.request_id WHERE r.model_id=? AND r.actor_staff_id=?", [tag, staffId]);
    await direct.execute("DELETE FROM ai_cost_reservations WHERE model_id=? AND actor_staff_id=?", [tag, staffId]);
    await direct.query(`DELETE FROM ai_budget_periods WHERE updated_by_staff_id=? AND period_key IN (${periods.map(() => "?").join(",")})`, [staffId, ...periods]);
    if (priceVersion) await direct.execute("DELETE FROM ai_model_prices WHERE price_version=? AND model_id=?", [priceVersion, tag]);
    await direct.execute("DELETE FROM ai_models WHERE model_id=?", [tag]); await direct.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
    const [[remaining]] = await direct.execute("SELECT (SELECT COUNT(*) FROM ai_cost_reservations WHERE model_id=?) reservations,(SELECT COUNT(*) FROM ai_models WHERE model_id=?) models,(SELECT COUNT(*) FROM staff WHERE staff_code=?) staff,(SELECT COUNT(*) FROM audit_logs WHERE staff_id=?) audit", [tag, tag, tag, staffId]);
    assert.ok(Object.values(remaining).every(n => Number(n) === 0)); assert.deepEqual(await snapshot(), baseline);
    console.log(JSON.stringify({ syntheticRemaining: 0, protectedHashes: "MATCH" }));
  }
  delete globalThis.__costActualDb; delete globalThis.__costFixture;
  if (otherPool) await otherPool.end(); if (pool) await pool.end(); await direct.end();
}
