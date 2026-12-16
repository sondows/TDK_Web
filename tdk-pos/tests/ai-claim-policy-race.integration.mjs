import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { eq } from "drizzle-orm";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.NODE_ENV, "test"); assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const tag = `CLAIM_${randomBytes(7).toString("hex")}`, period = `${9000 + randomBytes(2).readUInt16BE() % 900}-01`;
const protectedTables = ["staff", "staff_sessions", "program_trust_tokens", "admin_security_owners", "system_settings", "ai_models", "ai_model_prices", "ai_model_safety_policy", "ai_budget_periods", "ai_cost_reservations", "ai_dispatch_requests", "ai_admin_paid_permissions", "audit_logs", "menus", "menu_translations", "ai_knowledge_entries", "ai_batch_prices", "ai_batch_current_prices"];
const hash = value => createHash("sha256").update(value).digest("hex");
let baseline, staffId, priceVersion, pool;
async function snapshot() { const out = {}; for (const table of protectedTables) { const [rows] = await direct.query(`SELECT * FROM \`${table}\``); out[table] = { count: rows.length, hash: hash(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())) }; } return out; }
try {
  const [[server]] = await direct.query("SELECT DATABASE() name, VERSION() version, @@tx_isolation isolation_level"); assert.equal(server.name, "TDK_POS_TEST");
  baseline = await snapshot();
  assert.equal((await direct.execute("SELECT COUNT(*) n FROM ai_budget_periods WHERE period_key=?", [period]))[0][0].n, 0);
  const conn = await import("../src/db/index.ts"), schema = await import("../src/db/schema.ts"); pool = conn.pool;
  assert.equal((await pool.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  globalThis.__costActualDb = conn.db;
  const [staff] = await conn.db.insert(schema.staff).values({ staffCode: tag, name: tag, role: "STAFF", isActive: 0 }).$returningId(); staffId = staff.staffId;
  await conn.db.insert(schema.aiModels).values({ modelId: tag, displayName: tag, createdByStaffId: staffId, updatedByStaffId: staffId });
  const [price] = await conn.db.insert(schema.aiModelPrices).values({ modelId: tag, inputUsd: "1", cachedInputUsd: "0.1", outputUsd: "1", cacheStatus: "PRICED", serviceTier: "default", conditionsText: "synthetic", sourceUrl: "https://example.invalid", verifiedAt: new Date("2026-01-01T00:00:00Z"), effectiveFrom: new Date("2026-01-01T00:00:00Z"), boundedRatesVerified: 1, approvalStatus: "APPROVED", approvedByStaffId: staffId, approvedAt: new Date("2026-01-01T00:00:00Z") }).$returningId(); priceVersion = price.priceVersion;
  await direct.execute("INSERT INTO ai_budget_periods(period_key,area,budget_nano_usd,request_cap_nano_usd,updated_by_staff_id) VALUES (?,'GLOBAL',99999999,99999999,?),(?,'CUSTOMER',99999999,99999999,?)", [period, staffId, period, staffId]);
  globalThis.__costFixture = { period, fail: null, context: { modelId: tag, outputTokenBound: 100, keyGeneration: 1, priceVersion, modelRevision: 0, inputUsd: "1", cachedInputUsd: "0.1", outputUsd: "1", cacheStatus: "PRICED", chargesVerified: true } };
  let afterLock = null;
  globalThis.__claimPolicy = async tx => {
    const [model] = await tx.select().from(schema.aiModels).where(eq(schema.aiModels.modelId, tag)).for("update");
    if (afterLock) await afterLock();
    return { ...globalThis.__costFixture.context, modelRevision: model.revision };
  };
  const { reserveAiCost } = await import("../src/lib/ai-cost-reservation.ts"), { acquireAiDispatch } = await import("../src/lib/ai-dispatch-claim.ts");
  async function make() {
    const requestId = randomUUID(), subjectHash = hash(`subject-${requestId}`), idempotencyHash = hash(`idempotency-${requestId}`), requestDigest = hash(`payload-${requestId}`);
    await reserveAiCost({ requestId, purpose: "ORDER", actorStaffId: staffId, inputTokenBound: 100, dispatch: { subjectHash, idempotencyHash, requestDigest } });
    const [[row]] = await direct.execute("SELECT fingerprint FROM ai_dispatch_requests WHERE request_id=?", [requestId]);
    return { requestId, subjectHash, fingerprint: row.fingerprint, purpose: "ORDER", actorStaffId: staffId };
  }
  for (let i = 0; i < 3; i++) {
    const request = await make();
    await direct.beginTransaction(); await direct.execute("UPDATE ai_models SET revision=revision+1 WHERE model_id=?", [tag]);
    let settled = false; const pending = acquireAiDispatch(request).then(value => ({ value }), error => ({ error })).finally(() => { settled = true; });
    await new Promise(resolve => setTimeout(resolve, 200)); assert.equal(settled, false); await direct.commit();
    assert.match(String((await pending).error), /DISPATCH_POLICY_CHANGED/);
    const [[row]] = await direct.execute("SELECT r.status,r.transport_state,d.state,r.price_version FROM ai_cost_reservations r JOIN ai_dispatch_requests d USING(request_id) WHERE r.request_id=?", [request.requestId]);
    assert.equal(row.status, "RESERVED"); assert.equal(row.transport_state, "NOT_SENT"); assert.equal(row.state, "RESERVED"); assert.equal(Number(row.price_version), priceVersion);
  }
  for (let i = 0; i < 3; i++) {
    const request = await make(); let entered, release;
    const locked = new Promise(resolve => { entered = resolve; }), gate = new Promise(resolve => { release = resolve; });
    afterLock = async () => { entered(); await gate; };
    const pending = acquireAiDispatch(request); await locked;
    let updated = false; const update = direct.execute("UPDATE ai_models SET revision=revision+1 WHERE model_id=?", [tag]).finally(() => { updated = true; });
    await new Promise(resolve => setTimeout(resolve, 200)); assert.equal(updated, false); release();
    assert.equal((await pending).acquired, true); await update; afterLock = null;
    const [[row]] = await direct.execute("SELECT r.transport_state,d.state,r.price_version FROM ai_cost_reservations r JOIN ai_dispatch_requests d USING(request_id) WHERE r.request_id=?", [request.requestId]);
    assert.equal(row.transport_state, "UNKNOWN"); assert.equal(row.state, "DISPATCHING"); assert.equal(Number(row.price_version), priceVersion);
  }
  console.log(JSON.stringify({ database: server.name, version: server.version, isolation: server.isolation_level, modelRevisionPolicyFirst: 3, claimFirst: 3, context: "SYNTHETIC_MODEL_ONLY", externalRequests: 0 }));
} finally {
  await direct.rollback();
  if (staffId) {
    await direct.execute("DELETE d FROM ai_dispatch_requests d JOIN ai_cost_reservations r USING(request_id) WHERE r.model_id=? AND r.actor_staff_id=?", [tag, staffId]);
    await direct.execute("DELETE FROM ai_cost_reservations WHERE model_id=? AND actor_staff_id=?", [tag, staffId]);
    await direct.execute("DELETE FROM ai_budget_periods WHERE period_key=? AND updated_by_staff_id=?", [period, staffId]);
    if (priceVersion) await direct.execute("DELETE FROM ai_model_prices WHERE price_version=? AND model_id=?", [priceVersion, tag]);
    await direct.execute("DELETE FROM ai_models WHERE model_id=?", [tag]); await direct.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
    const [[remaining]] = await direct.execute("SELECT (SELECT COUNT(*) FROM staff WHERE staff_code=?) staff,(SELECT COUNT(*) FROM ai_models WHERE model_id=?) models,(SELECT COUNT(*) FROM ai_model_prices WHERE model_id=?) prices,(SELECT COUNT(*) FROM ai_cost_reservations WHERE model_id=?) reservations,(SELECT COUNT(*) FROM audit_logs WHERE staff_id=?) audit", [tag, tag, tag, tag, staffId]);
    assert.ok(Object.values(remaining).every(n => Number(n) === 0)); assert.deepEqual(await snapshot(), baseline); console.log(JSON.stringify({ syntheticRemaining: 0, protectedHashes: "MATCH" }));
  }
  delete globalThis.__claimPolicy; delete globalThis.__costActualDb; delete globalThis.__costFixture;
  if (pool) await pool.end(); await direct.end();
}
