import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import "next/dist/server/node-environment-baseline.js";
import { createRequestStoreForAPI } from "next/dist/server/async-storage/request-store.js";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external.js";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external.js";
import { NextRequest } from "next/server.js";
dotenv.config({ path: ".env.local", quiet: true }); assert.equal(process.env.NODE_ENV, "test"); assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const tag = `AI_AUTH_${randomBytes(7).toString("hex")}`, modelId = `${tag}_MODEL`, loginId = `x${randomBytes(6).toString("hex")}`;
const tables = ["staff", "staff_sessions", "program_trust_tokens", "admin_security_owners", "admin_auth_attempts", "ai_admin_paid_permissions", "audit_logs", "system_settings", "ai_models", "ai_model_prices", "ai_budget_periods", "ai_cost_reservations", "ai_dispatch_requests", "ai_batch_prices", "ai_batch_current_prices", "menus", "menu_translations", "ai_knowledge_entries"];
let baseline, staffId, regularId, tokenId, regularTokenId, pool, server, syntheticPrice, syntheticPeriod;
const hash = value => createHash("sha256").update(value).digest("hex");
async function snapshot() { const result = {}; for (const table of tables) { const [rows] = await direct.query(`SELECT * FROM \`${table}\``); result[table] = { n: rows.length, hash: hash(JSON.stringify(rows.map(x => JSON.stringify(x)).sort())) }; } return result; }
try {
  const [[db]] = await direct.query("SELECT DATABASE() name, VERSION() version,TIMESTAMPDIFF(SECOND,UTC_TIMESTAMP(),NOW()) timezone_offset_seconds"); assert.equal(db.name, "TDK_POS_TEST"); baseline = await snapshot();
  const auth = await import("../src/lib/auth.ts"), conn = await import("../src/db/index.ts"), schema = await import("../src/db/schema.ts"); pool = conn.pool;
  assert.equal((await pool.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  const pin = "382746", password = "SyntheticMaster!42";
  const [created] = await conn.db.insert(schema.staff).values({ staffCode: tag, name: tag, role: "MANAGER", adminLoginId: loginId, isActive: 1, adminEnabled: 1, employeePinHash: await auth.hashEmployeePin(pin), securityPasswordHash: await auth.hashSecurityPassword(password) }).$returningId(); staffId = created.staffId;
  const [regular] = await conn.db.insert(schema.staff).values({ staffCode: `${tag}_R`, name: tag, role: "MANAGER", adminLoginId: `${loginId}r`, isActive: 1, adminEnabled: 1, employeePinHash: await auth.hashEmployeePin(pin) }).$returningId(); regularId = regular.staffId;
  await conn.db.insert(schema.adminSecurityOwners).values({ staffId });
  await conn.db.insert(schema.aiModels).values({ modelId, displayName: tag, enabled: 1, createdByStaffId: staffId, updatedByStaffId: staffId });
  const trust = randomBytes(32).toString("base64url"), regularTrust = randomBytes(32).toString("base64url");
  const [trustRow] = await conn.db.insert(schema.programTrustTokens).values({ program: "ADM", tokenHash: hash(trust), enrolledByStaffId: staffId }).$returningId(); tokenId = trustRow.tokenId;
  const [regularTrustRow] = await conn.db.insert(schema.programTrustTokens).values({ program: "ADM", tokenHash: hash(regularTrust), enrolledByStaffId: regularId }).$returningId(); regularTokenId = regularTrustRow.tokenId;
  const login = await import("../src/app/api/admin-center/login/route.ts"), security = await import("../src/app/api/admin-center/security/owner-password/route.ts"), models = await import("../src/app/api/admin/ai/models/route.ts"), boundary = await import("../src/lib/admin-ai-boundary.ts"), cost = await import("../src/lib/ai-cost-reservation-context.ts"), execution = await import("../src/lib/ai-execution.ts"), adminHttp = await import("../src/lib/ai-admin-openai-http.ts");
  const [[adminSettings]] = await direct.query("SELECT COUNT(*) n FROM system_settings WHERE setting_key IN ('ai_admin_v1_enabled','ai_admin_v1_description_model','ai_admin_v1_translation_model')");
  assert.equal(adminSettings.n, 0, "This test must not change shared administrator settings");
  globalThis.__adminAiFixture = { settings: { enabled: false, descriptionModel: null, translationModel: null }, invalid: false };
  server = createServer(async (req, res) => {
    try {
      if (req.socket.remoteAddress !== "127.0.0.1") return res.writeHead(403).end();
      const chunks = []; for await (const c of req) chunks.push(c);
      const url = new URL(req.url, `http://${req.headers.host}`), headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
      headers.set("x-tdk-verified-https", "1");
      const request = new NextRequest(url, { method: req.method, headers, ...(req.method === "GET" ? {} : { body: Buffer.concat(chunks).toString("utf8") }) });
      const handler = url.pathname === "/login" ? login.POST : url.pathname === "/security" ? security.POST : url.pathname === "/models" ? (req.method === "GET" ? models.GET : models.POST) : url.pathname === "/test-only/description" ? async () => Response.json(await boundary.prepareAdminDescriptionGeneration()) : url.pathname === "/test-only/translation" ? async () => Response.json(await boundary.prepareAdminTranslation()) : url.pathname === "/test-only/cost" ? async () => { try { await conn.db.transaction(tx => cost.getAdminCostContext(tx, "ADMIN_TRANSLATION", Number(url.searchParams.get("staffId")))); return Response.json({ result: "CONTEXT" }); } catch (error) { return Response.json({ result: error.message }); } } : url.pathname === "/test-only/execute" ? async () => { try { const result = await execution.executeAdminMock({ purpose: "ADMIN_TRANSLATION", idempotencyKey: url.searchParams.get("id") ?? "", payload: { text: "synthetic" } }, async input => { assert.equal(input.maxOutputTokens, 2048); globalThis.__adminMockCalls++; return adminHttp.parseAdminOpenAiResponse({ id: "synthetic-response", model: modelId, status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "synthetic" }] }], usage: { input_tokens: 10, input_tokens_details: { cached_tokens: 0, cache_write_tokens: 4, cache_write_tokens_details: { ttl_30m_tokens: 4, ttl_12h_tokens: 0 } }, output_tokens: 5, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 15 } }); }); return Response.json({ result }); } catch (error) { return Response.json({ error: error.message }); } } : null;
      if (!handler) return res.writeHead(404).end();
      const response = await workAsyncStorage.run({ route: url.pathname }, () => workUnitAsyncStorage.run(createRequestStoreForAPI(request, url), () => handler(request)));
      res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(await response.text());
    } catch { res.writeHead(500).end(); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve)); const base = `http://127.0.0.1:${server.address().port}`;
  async function call(path, cookie = "", body) {
    const response = await fetch(`${base}${path}`, { method: body === undefined ? "GET" : "POST", headers: { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { origin: base.replace("http:", "https:"), "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(10000) });
    return { status: response.status, body: await response.json(), setCookie: response.headers.get("set-cookie") };
  }
  const trustCookie = `tdk_adm_trust_${tokenId}=${trust}`, regularTrustCookie = `tdk_adm_trust_${regularTokenId}=${regularTrust}`;
  assert.equal((await call("/test-only/translation")).body.reason, "AUTH_REQUIRED");
  assert.equal((await call("/login", trustCookie, { loginId, pin: "000000" })).status, 401);
  async function authenticate(id, trustHeader) { const r = await call("/login", trustHeader, { loginId: id, pin }); assert.equal(r.status, 200); const match = /tdk_admin_session=([^;]+)/.exec(r.setCookie ?? ""); assert.ok(match); return `${trustHeader}; tdk_admin_session=${match[1]}`; }
  const ownerCookie = await authenticate(loginId, trustCookie), secondCookie = await authenticate(loginId, trustCookie), regularCookie = await authenticate(`${loginId}r`, regularTrustCookie);
  assert.equal((await call(`/test-only/cost?staffId=${staffId}`, ownerCookie)).body.result, "ADMIN_AI_DISABLED_OR_MODEL_UNSET");
  assert.equal((await call(`/test-only/cost?staffId=${staffId}`, regularCookie)).body.result, "ADMIN_AUTH_REQUIRED");
  assert.equal((await call(`/test-only/cost?staffId=${regularId}`, ownerCookie)).body.result, "ADMIN_AUTH_REQUIRED");
  const [[freshTime]] = await direct.execute("SELECT DATE_FORMAT(logged_in_at,'%Y-%m-%dT%H:%i:%s') AS value FROM staff_sessions WHERE staff_id=? ORDER BY staff_session_id DESC LIMIT 1", [staffId]);
  const freshSkewSeconds = Math.round((Date.parse(`${freshTime.value}Z`) - Date.now()) / 1000);
  console.log(JSON.stringify({ syntheticSessionUtcSkewSeconds: freshSkewSeconds }));
  assert.equal((await call("/models", ownerCookie)).status, 428); assert.equal((await call("/models", regularCookie)).status, 403);
  assert.equal((await call("/test-only/translation", ownerCookie)).body.reason, "ADMIN_AI_DISABLED");
  globalThis.__adminAiFixture.settings = { enabled: true, descriptionModel: modelId, translationModel: modelId };
  assert.equal((await call("/test-only/translation", ownerCookie)).body.authorizedContext, true);
  globalThis.__adminAiFixture.settings = { enabled: false, descriptionModel: null, translationModel: null };
  const permissionRequest = { action: "setPaidAiPermission", targetStaffId: staffId, enabled: true, revision: null };
  assert.equal((await call("/models", ownerCookie, permissionRequest)).status, 428);
  assert.equal((await call("/models", regularCookie, permissionRequest)).status, 403);
  assert.equal((await call("/security", ownerCookie, { action: "verify", password: "invalid-synthetic" })).status, 401);
  assert.equal((await call("/security", ownerCookie, { action: "verify", password })).status, 200);
  assert.equal((await call("/models", ownerCookie)).status, 200); assert.equal((await call("/models", secondCookie)).status, 428);
  assert.equal((await call("/models", ownerCookie, permissionRequest)).status, 400);
  assert.equal((await call("/models", ownerCookie, { ...permissionRequest, enabled: false, revision: 0 })).status, 400);
  await direct.execute("INSERT INTO ai_admin_paid_permissions(staff_id,enabled,granted_by_staff_id) VALUES (?,1,?)", [regularId, staffId]);
  assert.equal((await call("/test-only/translation", ownerCookie)).body.reason, "ADMIN_AI_DISABLED");
  globalThis.__adminAiFixture.settings.enabled = true;
  assert.equal((await call("/test-only/translation", ownerCookie)).body.reason, "ADMIN_AI_MODEL_UNSET");
  globalThis.__adminAiFixture.settings.translationModel = modelId; globalThis.__adminAiFixture.settings.descriptionModel = modelId;
  const allowed = await call("/test-only/translation", ownerCookie, { staffId: regularId, purpose: "ORDER", area: "CUSTOMER", allowed: true });
  assert.equal(allowed.body.authorizedContext, true); assert.equal(allowed.body.allowed, false); assert.equal(allowed.body.staffId, staffId); assert.equal(allowed.body.purpose, "ADMIN_TRANSLATION"); assert.equal(allowed.body.area, "ADMIN");
  globalThis.__adminAiFixture.settings.enabled = false;
  assert.equal((await call("/test-only/translation", ownerCookie)).body.reason, "ADMIN_AI_DISABLED");
  globalThis.__adminAiFixture.settings.enabled = true;
  assert.equal((await call("/test-only/description", ownerCookie)).body.purpose, "ADMIN_DESCRIPTION_GENERATION");
  assert.equal((await call("/test-only/translation", regularCookie)).body.reason, "OWNER_REQUIRED");
  assert.equal((await call("/test-only/translation", "tdk_admin_session=forged-session")).body.reason, "AUTH_REQUIRED");
  await direct.execute("DELETE FROM admin_security_owners WHERE staff_id=?", [staffId]);
  assert.equal((await call("/models", ownerCookie)).status, 403);
  assert.equal((await call("/test-only/translation", ownerCookie)).body.reason, "OWNER_REQUIRED");
  assert.equal((await call(`/test-only/cost?staffId=${staffId}`, ownerCookie)).body.result, "ADMIN_AUTH_REQUIRED");
  await direct.execute("INSERT INTO admin_security_owners(staff_id) VALUES (?)", [staffId]);
  globalThis.__adminAiFixture.invalid = true; assert.equal((await call("/test-only/translation", ownerCookie)).body.reason, "ADMIN_AI_AUTHORIZATION_UNAVAILABLE"); globalThis.__adminAiFixture.invalid = false;
  await direct.execute("UPDATE ai_models SET enabled=0 WHERE model_id=?", [modelId]); assert.equal((await call("/test-only/translation", ownerCookie)).body.reason, "ADMIN_AI_MODEL_UNAVAILABLE");
  await direct.execute("UPDATE ai_models SET enabled=1 WHERE model_id=?", [modelId]);
  assert.equal((await call("/test-only/translation", ownerCookie)).body.authorizedContext, true);
  await direct.execute("UPDATE staff SET is_active=0 WHERE staff_id=?", [staffId]); assert.equal((await call("/test-only/translation", ownerCookie)).body.reason, "AUTH_REQUIRED");
  assert.equal((await call(`/test-only/cost?staffId=${staffId}`, ownerCookie)).body.result, "ADMIN_AUTH_REQUIRED");
  await direct.execute("UPDATE staff SET is_active=1,admin_enabled=0 WHERE staff_id=?", [staffId]); assert.equal((await call("/test-only/translation", ownerCookie)).body.reason, "AUTH_REQUIRED");
  await direct.execute("UPDATE staff SET admin_enabled=1 WHERE staff_id=?", [staffId]);
  await direct.execute("UPDATE staff_sessions SET owner_reauthenticated_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 6 MINUTE) WHERE staff_id=? AND session_type='ADMIN'", [staffId]);
  const [times] = await direct.execute("SELECT owner_reauthenticated_at FROM staff_sessions WHERE staff_id=? AND session_type='ADMIN'", [staffId]);
  assert.equal(times.length, 2, "Expected two synthetic owner sessions");
  assert.ok(times.every(row => row.owner_reauthenticated_at && Date.now() - row.owner_reauthenticated_at.getTime() > 5 * 60 * 1000), "Synthetic session timestamps must be older than five minutes");
  const [poolTimes] = await pool.execute("SELECT owner_reauthenticated_at FROM staff_sessions WHERE staff_id=? AND session_type='ADMIN'", [staffId]);
  assert.ok(poolTimes.every(row => row.owner_reauthenticated_at && Date.now() - row.owner_reauthenticated_at.getTime() > 5 * 60 * 1000), "Application pool timestamps must be older than five minutes");
  assert.equal((await call("/models", ownerCookie)).status, 428);
  const secondToken = /tdk_admin_session=([^;]+)/.exec(secondCookie)?.[1]; assert.ok(secondToken);
  await direct.execute("UPDATE staff_sessions SET status='LOGGED_OUT' WHERE session_token_hash=?", [hash(secondToken)]);
  assert.equal((await call("/test-only/translation", secondCookie)).body.reason, "AUTH_REQUIRED");
  assert.equal((await call(`/test-only/cost?staffId=${staffId}`, secondCookie)).body.result, "ADMIN_AUTH_REQUIRED");
  await direct.execute("UPDATE staff_sessions SET logged_in_at=DATE_SUB(NOW(),INTERVAL 7 HOUR) WHERE staff_id=? AND session_type='ADMIN'", [staffId]); assert.equal((await call("/test-only/translation", ownerCookie)).body.authorizedContext, true);
  await direct.execute("UPDATE staff_sessions SET logged_in_at=DATE_SUB(NOW(),INTERVAL 9 HOUR) WHERE staff_id=? AND session_type='ADMIN'", [staffId]); assert.equal((await call("/test-only/translation", ownerCookie)).body.reason, "AUTH_REQUIRED");
  assert.equal((await call(`/test-only/cost?staffId=${staffId}`, ownerCookie)).body.result, "ADMIN_AUTH_REQUIRED");
  if (process.env.AI_ADMIN_FULL_DB_TEST === "1") {
  const isolatedCase = process.env.AI_ADMIN_ISOLATED_CASE ?? "normal";
  assert.ok(["normal", "off", "key_disabled", "key_deleted", "key_changed", "price_invalid", "new_month"].includes(isolatedCase));
  // Isolate global settings/caps in connection-local TEMPORARY tables; never
  // modify a shared API key, model setting, price cap, or monthly budget.
  await direct.execute("UPDATE staff_sessions SET logged_in_at=NOW() WHERE staff_id=? AND status='ACTIVE'", [staffId]);
  if (isolatedCase === "normal") {
    const { approveManualManagedPrice } = await import("../src/lib/ai-model-management.ts");
    const approved = await approveManualManagedPrice({ modelId, revision: 0, currentPriceVersion: null, currency: "USD", unitTokens: 1000000, serviceTier: "default", contextProfile: "SHORT_272K", surchargeProfile: "NONE_FOR_REQUEST", boundedRatesVerified: true, inputUsd: "1", cachedInputUsd: "0.1", cacheWrite30mUsd: "1.25000000000", cacheWriteCondition: "STANDARD_30M", outputUsd: "2", cacheStatus: "PRICED", conditions: "synthetic standard short context", sourceUrl: "https://openai.com/pricing", verifiedAt: "2026-01-01", effectiveFrom: "2026-01-01T00:00:00Z", pendingReviews: [] }, staffId);
    syntheticPrice = approved.priceVersion; assert.equal(approved.changed, true);
  } else {
    const [price] = await conn.db.insert(schema.aiModelPrices).values({ modelId, inputUsd: "1", cachedInputUsd: "0.1", cacheWrite30mUsd: "1.25000000000", cacheWriteCondition: "STANDARD_30M", outputUsd: "2", cacheStatus: "PRICED", serviceTier: "default", conditionsText: "synthetic standard short context", sourceUrl: "https://openai.com/pricing", verifiedAt: new Date("2026-01-01T00:00:00Z"), effectiveFrom: new Date("2026-01-01T00:00:00Z"), boundedRatesVerified: 1, approvalStatus: isolatedCase === "price_invalid" ? "DRAFT" : "APPROVED", approvedByStaffId: staffId, approvedAt: new Date("2026-01-01T00:00:00Z") }).$returningId(); syntheticPrice = price.priceVersion;
  }
  await direct.execute("UPDATE ai_models SET current_price_version=?,text_verified=1,text_source=?,text_verified_at='2026-01-01' WHERE model_id=?", [syntheticPrice, "https://openai.com/pricing", modelId]);
  if (isolatedCase !== "normal") await direct.execute("INSERT INTO audit_logs(staff_id,action_type,entity_type,entity_id,description) VALUES (?,'AI_MODEL_MANUAL_PRICE_APPROVE','AI_MODEL',?,?)", [staffId, syntheticPrice, JSON.stringify({ modelId, profile: "STANDARD_SHORT_NO_SURCHARGES" })]);
  syntheticPeriod = `${9000 + randomBytes(2).readUInt16BE() % 900}-01`;
  assert.equal((await direct.execute("SELECT COUNT(*) n FROM ai_budget_periods WHERE period_key=?", [syntheticPeriod]))[0][0].n, 0);
  if (isolatedCase !== "new_month") await direct.execute("INSERT INTO ai_budget_periods(period_key,area,budget_nano_usd,request_cap_nano_usd,updated_by_staff_id) VALUES (?,'GLOBAL',10000000,10000000,?),(?,'ADMIN',10000000,10000000,?)", [syntheticPeriod, staffId, syntheticPeriod, staffId]);
  globalThis.__adminTestPeriod = syntheticPeriod; globalThis.__adminMockCalls = 0;
  const { encryptOpenAiKey, decryptOpenAiKey } = await import("../src/lib/openai-key-crypto.ts");
  const testMasterKey = randomBytes(32), syntheticCipher = encryptOpenAiKey("synthetic-only-test", testMasterKey);
  assert.equal(decryptOpenAiKey(syntheticCipher, testMasterKey), "synthetic-only-test");
  const acquired = pool.getConnection.bind(pool), initialized = new Set();
  pool.getConnection = async (...args) => {
    const connection = await acquired(...args);
    if (!initialized.has(connection.threadId)) {
      try {
        await connection.query("CREATE TEMPORARY TABLE system_settings (setting_key VARCHAR(100) NOT NULL PRIMARY KEY, setting_value VARCHAR(255) NOT NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_by_staff_id BIGINT UNSIGNED NULL) ENGINE=InnoDB");
        await connection.query("CREATE TEMPORARY TABLE ai_model_safety_policy (policy_id TINYINT UNSIGNED NOT NULL PRIMARY KEY, max_input_usd DECIMAL(20,9) NULL, max_output_usd DECIMAL(20,9) NULL, revision BIGINT UNSIGNED NOT NULL DEFAULT 0, updated_by_staff_id BIGINT UNSIGNED NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB");
        const settings = [
          ["ai_admin_v1_enabled", JSON.stringify(isolatedCase !== "off")], ["ai_admin_v1_description_model", JSON.stringify(modelId)], ["ai_admin_v1_translation_model", JSON.stringify(modelId)],
          ["api_openai_v1_meta", JSON.stringify({ enabled: isolatedCase !== "key_disabled" && isolatedCase !== "key_deleted", suffix: isolatedCase === "key_deleted" ? null : "test", parts: isolatedCase === "key_deleted" ? 0 : 1, revision: 0, keyGeneration: isolatedCase === "key_changed" ? 46 : 45 })],
          ["api_openai_v1_models", JSON.stringify({ generation: 45, ids: [modelId], checkedAt: "2026-01-01T00:00:00Z" })],
          ["api_openai_v1_secret_0", syntheticCipher], ["ai_model_cached_input_cap_v1", JSON.stringify({ value: "10" })],
        ];
        for (const [key, value] of settings) await connection.execute("INSERT INTO system_settings(setting_key,setting_value) VALUES (?,?)", [key, value]);
        await connection.execute("INSERT INTO ai_model_safety_policy(policy_id,max_input_usd,max_output_usd,revision) VALUES (1,10,10,0)");
        initialized.add(connection.threadId);
      } catch (error) { connection.release(); throw error; }
    }
    return connection;
  };
  const first = await call("/test-only/execute?id=synthetic_request_12345", ownerCookie);
  if (isolatedCase !== "normal") {
    const expected = isolatedCase === "off" ? "ADMIN_AI_DISABLED_OR_MODEL_UNSET" : isolatedCase === "new_month" ? "BUDGET_UNCONFIGURED" : "PRICE_OR_MODEL_UNAPPROVED";
    assert.equal(first.body.error, expected, JSON.stringify(first.body));
    assert.equal(globalThis.__adminMockCalls, 0);
    const [[count]] = await direct.execute("SELECT COUNT(*) n FROM ai_cost_reservations WHERE model_id=? AND actor_staff_id=?", [modelId, staffId]);
    assert.equal(count.n, 0);
    console.log(JSON.stringify({ isolatedCase, expected, providerCalls: 0, syntheticCipherRoundTrip: "PASS", settings: "TEMPORARY_INSERT_ONLY" }));
  } else {
  assert.equal(first.body.result?.status, "SETTLED", JSON.stringify(first.body));
  assert.equal(first.body.result?.actualNanoUsd, "21000");
  assert.equal(globalThis.__adminMockCalls, 1);
  const again = await call("/test-only/execute?id=synthetic_request_12345", ownerCookie);
  assert.equal(again.body.result?.state, "SETTLED"); assert.equal(globalThis.__adminMockCalls, 1);
  assert.equal((await call("/test-only/execute?id=synthetic_request_12345", regularCookie)).body.error, "ADMIN_AUTH_REQUIRED");
  const [[settled]] = await direct.execute("SELECT r.request_id,r.status,r.price_version,r.input_token_bound,r.output_token_bound,r.cache_write_30m_usd,r.cache_write_condition,d.cache_write_30m_tokens,d.cache_write_12h_tokens,d.state,d.actual_nano_usd FROM ai_cost_reservations r JOIN ai_dispatch_requests d USING(request_id) WHERE r.model_id=? AND r.actor_staff_id=?", [modelId, staffId]);
  assert.equal(settled.status, "SETTLED"); assert.equal(settled.state, "SETTLED"); assert.equal(Number(settled.price_version), syntheticPrice); assert.equal(settled.output_token_bound, 2048); assert.equal(settled.actual_nano_usd, "21000"); assert.equal(settled.cache_write_30m_usd, "1.25000000000"); assert.equal(settled.cache_write_condition, "STANDARD_30M"); assert.equal(settled.cache_write_30m_tokens, 4); assert.equal(settled.cache_write_12h_tokens, 0);
  const { readAiExecution } = await import("../src/lib/ai-execution-evidence.ts"), { canonicalRequestDigest } = await import("../src/lib/ai-dispatch-fingerprint.ts");
  const stolen = { requestId: settled.request_id, purpose: "ADMIN_TRANSLATION", actorStaffId: regularId, inputTokenBound: settled.input_token_bound,
    subjectHash: hash(`admin-subject-v1:${staffId}`), idempotencyHash: hash("admin-idempotency-v1:synthetic_request_12345"), requestDigest: canonicalRequestDigest({ text: "synthetic" }) };
  await assert.rejects(readAiExecution(stolen), /EXECUTION_NOT_FOUND_OR_DENIED/);
  const [[totals]] = await direct.execute("SELECT SUM(spent_nano_usd) spent,SUM(reserved_nano_usd) reserved FROM ai_budget_periods WHERE period_key=?", [syntheticPeriod]);
  assert.equal(totals.spent, "42000"); assert.equal(totals.reserved, "0");
  await direct.execute("UPDATE ai_models SET enabled=0 WHERE model_id=?", [modelId]);
  assert.equal((await call("/test-only/execute?id=synthetic_disabled_12345", ownerCookie)).body.error, "PRICE_OR_MODEL_UNAPPROVED");
  await direct.execute("UPDATE ai_models SET enabled=1 WHERE model_id=?", [modelId]);
  await direct.beginTransaction();
  await direct.execute("UPDATE ai_models SET enabled=0 WHERE model_id=?", [modelId]);
  let raceFinished = false;
  const race = call("/test-only/execute?id=synthetic_modelrace_12345", ownerCookie).finally(() => { raceFinished = true; });
  await new Promise(resolve => setTimeout(resolve, 250)); assert.equal(raceFinished, false, "Model policy should wait on the independent connection");
  await direct.commit(); assert.equal((await race).body.error, "PRICE_OR_MODEL_UNAPPROVED");
  await direct.execute("UPDATE ai_models SET enabled=1 WHERE model_id=?", [modelId]);
  await direct.execute("UPDATE ai_budget_periods SET budget_nano_usd=spent_nano_usd WHERE period_key=?", [syntheticPeriod]);
  assert.equal((await call("/test-only/execute?id=synthetic_budget_123456", ownerCookie)).body.error, "BUDGET_LIMIT");
  assert.equal(globalThis.__adminMockCalls, 1);
  const { approveManualManagedPrice } = await import("../src/lib/ai-model-management.ts");
  const [[modelRevision]] = await direct.execute("SELECT revision FROM ai_models WHERE model_id=?", [modelId]);
  const nextPrice = await approveManualManagedPrice({ modelId, revision: Number(modelRevision.revision), currentPriceVersion: syntheticPrice, currency: "USD", unitTokens: 1000000, serviceTier: "default", contextProfile: "SHORT_272K", surchargeProfile: "NONE_FOR_REQUEST", boundedRatesVerified: true, inputUsd: "1", cachedInputUsd: "0.1", cacheWrite30mUsd: "1.50000000000", cacheWriteCondition: "STANDARD_30M", outputUsd: "2", cacheStatus: "PRICED", conditions: "synthetic standard short context", sourceUrl: "https://openai.com/pricing", verifiedAt: "2026-01-02", effectiveFrom: "2026-01-02T00:00:00Z", pendingReviews: [] }, staffId);
  assert.equal(nextPrice.changed, true); assert.notEqual(nextPrice.priceVersion, syntheticPrice);
  const [[oldSnapshot]] = await direct.execute("SELECT cache_write_30m_usd,cache_write_condition,price_version FROM ai_cost_reservations WHERE request_id=?", [settled.request_id]);
  assert.equal(oldSnapshot.cache_write_30m_usd, "1.25000000000"); assert.equal(oldSnapshot.cache_write_condition, "STANDARD_30M"); assert.equal(Number(oldSnapshot.price_version), syntheticPrice);
  console.log(JSON.stringify({ authenticatedAdminMock: "PASS", storage: "REAL_DB_WITH_CONNECTION_LOCAL_SETTINGS_AND_CAPS", provider: "MOCK", duplicateCalls: globalThis.__adminMockCalls, syntheticCipherRoundTrip: "PASS", keyStoreDecryption: "NOT_TESTED" }));
  }
  }
  console.log(JSON.stringify({ database: db.name, version: db.version, databaseUtcOffsetSeconds: db.timezone_offset_seconds, httpLogin: "PASS", reauthentication: "PASS", ownerOnly: "PASS", legacyPermissionIgnored: "PASS", authorizedContextOnly: "PASS", settings: "MOCKED", rateLimiter: "MOCKED", ingress: "MOCKED", externalAiRequests: 0 }));
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  await direct.rollback();
  if (staffId) {
    await direct.execute("DELETE d FROM ai_dispatch_requests d JOIN ai_cost_reservations r USING(request_id) WHERE r.model_id=? AND r.actor_staff_id=?", [modelId, staffId]);
    await direct.execute("DELETE FROM ai_cost_reservations WHERE model_id=? AND actor_staff_id=?", [modelId, staffId]);
    if (syntheticPeriod) await direct.execute("DELETE FROM ai_budget_periods WHERE period_key=? AND updated_by_staff_id=?", [syntheticPeriod, staffId]);
    await direct.execute("DELETE FROM ai_admin_paid_permissions WHERE staff_id IN (?,?)", [staffId, regularId ?? staffId]);
    await direct.execute("DELETE FROM audit_logs WHERE staff_id IN (?,?)", [staffId, regularId ?? staffId]);
    await direct.execute("DELETE FROM staff_sessions WHERE staff_id IN (?,?)", [staffId, regularId ?? staffId]);
    await direct.execute("DELETE FROM program_trust_tokens WHERE token_id IN (?,?)", [tokenId ?? 0, regularTokenId ?? 0]);
    await direct.execute("DELETE FROM admin_security_owners WHERE staff_id=?", [staffId]);
    if (syntheticPrice) { await direct.execute("UPDATE ai_models SET current_price_version=NULL WHERE model_id=?", [modelId]); await direct.execute("DELETE FROM ai_model_prices WHERE model_id=?", [modelId]); }
    await direct.execute("DELETE FROM ai_models WHERE model_id=?", [modelId]);
    await direct.execute("DELETE FROM staff WHERE staff_id IN (?,?) AND staff_code IN (?,?)", [staffId, regularId ?? staffId, tag, `${tag}_R`]);
    const [[left]] = await direct.execute("SELECT (SELECT COUNT(*) FROM staff WHERE staff_code IN (?,?)) staff,(SELECT COUNT(*) FROM staff_sessions WHERE staff_id IN (?,?)) sessions,(SELECT COUNT(*) FROM ai_admin_paid_permissions WHERE staff_id IN (?,?)) grants,(SELECT COUNT(*) FROM audit_logs WHERE staff_id IN (?,?)) audit,(SELECT COUNT(*) FROM ai_models WHERE model_id=?) models", [tag, `${tag}_R`, staffId, regularId ?? staffId, staffId, regularId ?? staffId, staffId, regularId ?? staffId, modelId]);
    assert.ok(Object.values(left).every(x => Number(x) === 0)); assert.deepEqual(await snapshot(), baseline); console.log(JSON.stringify({ syntheticRemaining: 0, protectedHashes: "MATCH" }));
  }
  delete globalThis.__adminAiFixture; delete globalThis.__adminTestPeriod; delete globalThis.__adminMockCalls; if (pool) await pool.end(); await direct.end();
}
