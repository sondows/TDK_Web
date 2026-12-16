import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { register } from "node:module";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import "next/dist/server/node-environment-baseline.js";
import { createRequestStoreForAPI } from "next/dist/server/async-storage/request-store.js";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external.js";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external.js";
import { NextRequest } from "next/server.js";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
const query = async (sql, args = []) => (await direct.execute(sql, args))[0];
const hash = value => createHash("sha256").update(value).digest("hex");
const tag = `AI1A${randomBytes(5).toString("hex")}`;
const previousMaster = process.env.TDK_API_ENCRYPTION_KEY;
const originalFetch = globalThis.fetch;
const fixture = [];
const probeGenerations = new Set();
let server, pool, actorId;
const fields = ["loginMethod", "loginId", "organization", "project", "cardIssuer", "cardAlias", "cardLast4", "billingMemo", "keyName"];
const emptyInfo = Object.fromEntries(fields.map(field => [field, ""]));
const keys = ["api_openai_v1_meta", "api_openai_v1_connection", "api_openai_v1_probe_attempt", "api_openai_v1_models", ...Array.from({ length: 4 }, (_, i) => `api_openai_v1_secret_${i}`), ...fields.map(field => `api_openai_v1_info_${field}`)];
try {
  assert.equal((await query("SELECT DATABASE() AS name"))[0].name, "TDK_POS_TEST");
  const serverDb = await (await fetch("http://localhost:3000/api/db-test", { signal: AbortSignal.timeout(10000) })).json();
  assert.equal(serverDb.result[0].database_name, "TDK_POS_TEST");
  assert.equal((await query(`SELECT COUNT(*) AS n FROM system_settings WHERE setting_key IN (${keys.map(() => "?").join(",")})`, keys))[0].n, 0,
    "Existing OpenAI settings must never be overwritten by this test");
  assert.equal((await query("SELECT COUNT(*) AS n FROM system_settings WHERE setting_key LIKE 'ai_assistant_v1_%'"))[0].n, 0,
    "Existing AI settings must never be overwritten by this test");
  assert.equal((await query("SELECT COUNT(*) AS n FROM ai_model_discovery_snapshots"))[0].n, 0,
    "Existing discovery snapshots must never be overwritten by this test");
  async function person(owner) {
    const id = Number((await query(`INSERT INTO staff (staff_code,name,role,is_active,admin_enabled,security_password_hash)
      VALUES (?,?,'MANAGER',1,1,?)`, [tag + fixture.length, tag, owner ? "synthetic-test-hash" : null])).insertId);
    const item = { id }; fixture.push(item);
    if (owner) await query("INSERT INTO admin_security_owners (staff_id) VALUES (?)", [id]);
    const trust = randomBytes(32).toString("base64url"), token = `admin.${randomBytes(32).toString("base64url")}`;
    item.trust = Number((await query("INSERT INTO program_trust_tokens(program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)", [hash(trust), id])).insertId);
    item.session = Number((await query(`INSERT INTO staff_sessions(staff_id,trust_token_id,session_token_hash,session_type,status,owner_reauthenticated_at)
      VALUES (?,?,?,'ADMIN','ACTIVE',CURRENT_TIMESTAMP)`, [id, item.trust, hash(token)])).insertId);
    return { id, cookie: `tdk_admin_session=${token}; tdk_adm_trust_${item.trust}=${trust}` };
  }
  const owner = await person(true), ordinary = await person(false), otherOwner = await person(true); actorId = owner.id;
  const actualGet = async cookie => fetch("http://localhost:3000/api/admin/security/openai", {
    headers: { cookie }, signal: AbortSignal.timeout(20000), cache: "no-store",
  });
  assert.equal((await actualGet(owner.cookie)).status, 200);
  assert.equal((await actualGet(ordinary.cookie)).status, 403);
  console.log("PASS existing TEST server: authenticated owner read and non-owner denial");
  process.env.TDK_API_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  register("./qr-promotion-test-loader.mjs", import.meta.url);
  const [route, testRoute, aiRoute, settings, aiSettings, connection, provider] = await Promise.all([import("../src/app/api/admin/security/openai/route.ts"),
    import("../src/app/api/admin/security/openai/test/route.ts"), import("../src/app/api/admin/ai/settings/route.ts"), import("../src/lib/openai-api-settings.ts"), import("../src/lib/ai-settings.ts"), import("../src/db/index.ts"), import("../src/lib/openai-provider.ts")]);
  pool = connection.pool;
  // Test-only loopback HTTP bridge invokes the real handler and normal Next request context.
  server = createServer(async (req, res) => {
    try {
      if (req.socket.remoteAddress !== "127.0.0.1") { res.writeHead(403).end(); return; }
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      const url = new URL(req.url, `http://${req.headers.host}`);
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) if (typeof value === "string") headers.set(key, value);
      // Emulate the existing trusted HTTPS ingress inside this isolated bridge only.
      headers.set("x-tdk-verified-https", "1");
      const request = new NextRequest(url, { method: req.method, headers,
        ...(["GET", "HEAD"].includes(req.method) ? {} : { body: Buffer.concat(chunks).toString("utf8") || undefined }) });
      const response = await workAsyncStorage.run({ route: url.pathname }, () => workUnitAsyncStorage.run(
        createRequestStoreForAPI(request, url), () => (url.pathname.endsWith("/test") ? testRoute : url.pathname.endsWith("/ai/settings") ? aiRoute : route)[req.method](request)));
      res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(await response.text());
    } catch { res.writeHead(500).end(); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let probeEntered = null, probeRelease = null, probeCalls = 0, textCalls = 0, probeFailure = false;
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("https://api.openai.com/")) {
      if (String(url) === "https://api.openai.com/v1/responses") {
        textCalls++;
        const body = JSON.parse(options.body);
        assert.ok(["gpt-6-luna", "gpt-5.6-luna"].includes(body.model));
        assert.equal(body.store, false);
        return Response.json({ id: "resp_mock", model: body.model, status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "mock" }] }], usage: { input_tokens: 8, output_tokens: 3, total_tokens: 11 } });
      }
      probeCalls++; assert.equal(String(url), "https://api.openai.com/v1/models");
      assert.ok(options.headers.Authorization.startsWith("Bearer sk-test-"));
      probeEntered?.resolve(); if (probeRelease) await probeRelease.promise;
      if (probeFailure) return Response.json({ error: { message: "synthetic failure" } }, { status: 401 });
      return Response.json({ data: [{ id: "gpt-6-luna" }, { id: "gpt-5.6-luna" }, { id: "gpt-6.2-astra" }, { id: "text-embedding-3-small" }] }, { headers: { "x-request-id": "req_test" } });
    }
    return originalFetch(url, options);
  };
  let revision = 0, info = { ...emptyInfo };
  const request = async (method, cookie, body, origin = base.replace("http:", "https:")) => {
    if (method === "PUT") body = { revision, info, ...body };
    if (method === "DELETE") body = { revision, ...body };
    const response = await fetch(`${base}/api/admin/security/openai`, { method, headers: { ...(cookie ? { cookie } : {}),
      ...(method === "GET" ? {} : { origin, "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(10000) });
    const text = await response.text();
    const data = JSON.parse(text);
    if (response.ok && Number.isSafeInteger(data.revision)) { revision = data.revision; info = data.info; }
    return { status: response.status, text };
  };
  const read = result => JSON.parse(result.text);
  const aiRequest = async (method, body) => {
    const response = await fetch(`${base}/api/admin/ai/settings`, { method, headers: { cookie: owner.cookie, ...(method === "GET" ? {} : { origin: base.replace("http:", "https:"), "content-type": "application/json" }) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(10000) });
    return { status: response.status, data: await response.json() };
  };
  assert.equal((await request("GET", "")).status, 401);
  assert.equal((await request("GET", "tdk_pos_session=synthetic; tdk_hos_session=synthetic; tdkon_qr_session=synthetic")).status, 401);
  assert.equal((await request("GET", ordinary.cookie)).status, 403);
  assert.equal((await request("PUT", ordinary.cookie, { apiKey: "", enabled: false })).status, 403);
  await query("UPDATE staff SET is_active=0 WHERE staff_id=?", [owner.id]);
  assert.equal((await request("GET", owner.cookie)).status, 401);
  await query("UPDATE staff SET is_active=1 WHERE staff_id=?", [owner.id]);
  await query("UPDATE staff_sessions SET logged_in_at=DATE_SUB(NOW(), INTERVAL 48 HOUR) WHERE staff_session_id=?", [fixture[0].session]);
  assert.equal((await request("GET", owner.cookie)).status, 401);
  await query("UPDATE staff_sessions SET logged_in_at=CURRENT_TIMESTAMP WHERE staff_session_id=?", [fixture[0].session]);
  await query("UPDATE staff_sessions SET owner_reauthenticated_at=DATE_SUB(NOW(), INTERVAL 48 HOUR) WHERE staff_session_id=?", [fixture[0].session]);
  assert.equal((await request("GET", owner.cookie)).status, 428);
  await query("UPDATE staff_sessions SET owner_reauthenticated_at=CURRENT_TIMESTAMP WHERE staff_session_id=?", [fixture[0].session]);
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: true })).status, 400);
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: false }, "http://example.invalid")).status, 403);
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: false }, base)).status, 403);
  const first = `sk-test-${"x".repeat(170)}-a123`, second = `sk-test-${"y".repeat(170)}-b456`;
  const correctMaster = process.env.TDK_API_ENCRYPTION_KEY;
  delete process.env.TDK_API_ENCRYPTION_KEY;
  assert.equal((await request("PUT", owner.cookie, { apiKey: first, enabled: false })).status, 400);
  process.env.TDK_API_ENCRYPTION_KEY = "invalid";
  assert.equal((await request("PUT", owner.cookie, { apiKey: first, enabled: false })).status, 400);
  process.env.TDK_API_ENCRYPTION_KEY = correctMaster;
  let result = await request("PUT", owner.cookie, { apiKey: first, enabled: false });
  assert.equal(result.status, 200);
  assert.equal(read(result).enabled, false); assert.equal(read(result).configured, true);
  assert.ok(!result.text.includes(first) && !result.text.includes(correctMaster));
  const originalEncrypted = await query("SELECT setting_key,setting_value,updated_at FROM system_settings WHERE setting_key LIKE 'api_openai_v1_secret_%' ORDER BY setting_key");
  const reference = { loginMethod: "Google", loginId: "synthetic@example.invalid", organization: "Synthetic org", project: "Synthetic project",
    cardIssuer: "Test bank", cardAlias: "Test card", cardLast4: "1234", billingMemo: "reference", keyName: "Test key" };
  const outdated = revision;
  result = await request("PUT", owner.cookie, { apiKey: "", enabled: false, info: reference });
  assert.equal(result.status, 200); assert.deepEqual(read(result).info, reference);
  assert.deepEqual(await query("SELECT setting_key,setting_value,updated_at FROM system_settings WHERE setting_key LIKE 'api_openai_v1_secret_%' ORDER BY setting_key"), originalEncrypted);
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: false, info: { ...reference, cardLast4: "12345" } })).status, 400);
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: false, info: { ...reference, cardLast4: "12ab" } })).status, 400);
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: false, info: { ...reference, billingMemo: "4111 1111 1111 1111" } })).status, 400);
  assert.equal((await request("PUT", owner.cookie, { apiKey: first, enabled: false, info: { ...reference, cardLast4: "12345" } })).status, 400);
  assert.deepEqual(await query("SELECT setting_key,setting_value,updated_at FROM system_settings WHERE setting_key LIKE 'api_openai_v1_secret_%' ORDER BY setting_key"), originalEncrypted);
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: false, revision: outdated, info: { ...reference, project: "stale" } })).status, 409);
  assert.equal((await request("DELETE", owner.cookie, { revision: outdated })).status, 409);
  result = await request("GET", owner.cookie); assert.deepEqual(read(result).info, reference);
  const revised = { ...reference, loginId: "second@example.invalid", organization: "Other synthetic org", cardIssuer: "Other bank" };
  result = await request("PUT", owner.cookie, { apiKey: "", enabled: false, info: revised });
  assert.equal(result.status, 200); assert.deepEqual(read(result).info, revised);
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: false, info: reference })).status, 200);
  const sameRevision = revision;
  const concurrent = await Promise.all([["first", owner.cookie], ["second", otherOwner.cookie]].map(([cardAlias, cookie]) => request("PUT", cookie,
    { apiKey: "", enabled: false, revision: sameRevision, info: { ...reference, cardAlias } })));
  assert.deepEqual(concurrent.map(item => item.status).sort(), [200, 409]);
  result = await request("GET", owner.cookie);
  assert.ok(["first", "second"].includes(read(result).info.cardAlias));
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: false, info: reference })).status, 200);
  const stored = await query(`SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN (${keys.map(() => "?").join(",")})`, keys);
  assert.ok(stored.length >= 3 && !JSON.stringify(stored).includes(first));
  result = await request("PUT", owner.cookie, { apiKey: "", enabled: true });
  assert.equal(result.status, 200); assert.ok((await settings.getEnabledOpenAiApiKey()) === first);
  delete process.env.TDK_API_ENCRYPTION_KEY;
  await assert.rejects(settings.getEnabledOpenAiApiKey(), /안전하게/);
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: true })).status, 400);
  process.env.TDK_API_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  await assert.rejects(settings.getEnabledOpenAiApiKey(), /안전하게/);
  process.env.TDK_API_ENCRYPTION_KEY = correctMaster;
  result = await request("GET", owner.cookie); assert.equal(result.status, 200);
  assert.ok(!result.text.includes(first) && !result.text.includes(correctMaster) &&
    !stored.filter(row => row.setting_key.startsWith("api_openai_v1_secret_")).some(row => result.text.includes(row.setting_value)));
  await request("PUT", owner.cookie, { apiKey: "", enabled: false });
  assert.equal(await settings.getEnabledOpenAiApiKey(), null);
  assert.equal((await request("PUT", owner.cookie, { apiKey: second, enabled: true })).status, 200);
  assert.ok((await settings.getEnabledOpenAiApiKey()) === second);
  assert.deepEqual(info, reference);
  const chunkKey = "api_openai_v1_secret_0";
  const chunk = await query("SELECT setting_value FROM system_settings WHERE setting_key=?", [chunkKey]);
  const value = chunk[0].setting_value;
  await query("UPDATE system_settings SET setting_value=? WHERE setting_key=? AND updated_by_staff_id=?", [`${value[0] === "v" ? "w" : "v"}${value.slice(1)}`, chunkKey, actorId]);
  await assert.rejects(settings.getEnabledOpenAiApiKey(), /안전하게/);
  await query("UPDATE system_settings SET setting_value=? WHERE setting_key=? AND updated_by_staff_id=?", [value, chunkKey, actorId]);
  assert.equal((await request("DELETE", owner.cookie)).status, 200);
  assert.equal(await settings.getEnabledOpenAiApiKey(), null);
  assert.deepEqual(info, reference);
  await assert.rejects(provider.listOpenAiModels(), { code: "KEY_MISSING" });
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: true })).status, 400);
  const logs = await query("SELECT action_type,description FROM audit_logs WHERE staff_id IN (?,?) AND entity_type='EXTERNAL_API' ORDER BY audit_log_id", [actorId, otherOwner.id]);
  assert.deepEqual(logs.map(row => row.action_type), ["API_REGISTER", "API_INFO_UPDATE", "API_INFO_UPDATE", "API_INFO_UPDATE", "API_INFO_UPDATE", "API_INFO_UPDATE", "API_ENABLE", "API_DISABLE", "API_CHANGE", "API_ENABLE", "API_DELETE"]);
  assert.ok(!JSON.stringify(logs).includes(first) && !JSON.stringify(logs).includes(second) && !JSON.stringify(logs).includes(correctMaster) && !JSON.stringify(logs).includes(reference.loginId));
  assert.equal((await request("PUT", owner.cookie, { apiKey: first, enabled: false })).status, 200);
  await assert.rejects(provider.listOpenAiModels(), { code: "API_DISABLED" });
  const blockedText = await provider.generateOpenAiText({ purpose: "ORDER", instructions: "test", message: "test" });
  assert.equal(blockedText.record.error, "API_DISABLED"); assert.equal(probeCalls, 0);
  const probe = async cookie => {
    const response = await fetch(`${base}/api/admin/security/openai/test`, { method: "POST", headers: { cookie, origin: base.replace("http:", "https:") }, signal: AbortSignal.timeout(15000) });
    const data = await response.json();
    if (response.status === 200 && data.success) {
      const rows = await query("SELECT setting_value FROM system_settings WHERE setting_key='api_openai_v1_meta' AND updated_by_staff_id IN (?,?)",[owner.id,otherOwner.id]);
      if (rows[0]) probeGenerations.add(JSON.parse(rows[0].setting_value).keyGeneration);
    }
    return { status: response.status, data };
  };
  assert.equal((await probe(ordinary.cookie)).status, 403); assert.equal(probeCalls, 0);
  process.env.TDK_API_ENCRYPTION_KEY = "invalid";
  assert.equal((await probe(owner.cookie)).status, 400); assert.equal(probeCalls, 0);
  process.env.TDK_API_ENCRYPTION_KEY = correctMaster;
  probeEntered = Promise.withResolvers(); probeRelease = Promise.withResolvers();
  const pending = probe(owner.cookie); await Promise.race([probeEntered.promise, new Promise((_, reject) => setTimeout(() => reject(new Error("probe did not start")), 8000))]);
  assert.equal((await probe(otherOwner.cookie)).status, 409); assert.equal(probeCalls, 1);
  const updated = { ...reference, organization: "updated while testing" };
  assert.equal((await request("PUT", otherOwner.cookie, { apiKey: "", enabled: false, info: updated })).status, 200);
  probeRelease.resolve(); assert.equal((await pending).status, 200);
  result = await request("GET", owner.cookie); assert.equal(read(result).connection.status, "OK"); assert.equal(read(result).info.organization, updated.organization);
  assert.deepEqual((await settings.getOpenAiModelCatalog()).catalog.ids, ["gpt-6-luna", "gpt-5.6-luna"]);
  const currentGeneration = JSON.parse((await query("SELECT setting_value FROM system_settings WHERE setting_key='api_openai_v1_meta'"))[0].setting_value).keyGeneration;
  const checked = JSON.parse((await query("SELECT setting_value FROM system_settings WHERE setting_key='api_openai_v1_connection'"))[0].setting_value);
  const snapshot = (await query("SELECT DATE_FORMAT(checked_at,'%Y-%m-%dT%H:%i:%s') AS utc_time FROM ai_model_discovery_snapshots WHERE key_generation=?",[currentGeneration]))[0];
  assert.equal(snapshot.utc_time,checked.checkedAt.slice(0,19));
  assert.deepEqual((await query("SELECT model_id FROM ai_model_discoveries WHERE key_generation=? ORDER BY model_id",[currentGeneration])).map(row=>row.model_id),
    ["gpt-5.6-luna","gpt-6-luna","gpt-6.2-astra","text-embedding-3-small"]);
  let ai = await aiRequest("GET");
  assert.equal(ai.status, 200);
  const originalAiRevision = ai.data.revision;
  const picked = { ...ai.data.settings, orderEnabled: true, translationEnabled: true, orderModel: "gpt-6-luna", translationModel: "gpt-5.6-luna" };
  ai = await aiRequest("PUT", { revision: originalAiRevision, settings: picked });
  assert.equal(ai.status, 200);
  assert.equal((await aiRequest("PUT", { revision: ai.data.revision, settings: { ...picked, orderModel: "gpt-6.2-astra" } })).status, 400);
  assert.equal((await aiRequest("PUT", { revision: ai.data.revision, settings: { ...picked, orderModel: "text-embedding-3-small" } })).status, 400);
  assert.equal((await aiRequest("PUT", { revision: originalAiRevision, settings: picked })).status, 409);
  const same = { ...picked, translationModel: "gpt-6-luna" };
  ai = await aiRequest("PUT", { revision: ai.data.revision, settings: same }); assert.equal(ai.status, 200);
  ai = await aiRequest("PUT", { revision: ai.data.revision, settings: picked }); assert.equal(ai.status, 200);
  assert.equal((await provider.generateOpenAiText({ purpose: "ORDER", instructions: "test", message: "test" })).record.error, "API_DISABLED");
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: true })).status, 200);
  const orderCall = await provider.generateOpenAiText({ purpose: "ORDER", instructions: "test", message: "test" });
  const translationCall = await provider.generateOpenAiText({ purpose: "TRANSLATION", instructions: "test", message: "test" });
  assert.equal(orderCall.record.success, true); assert.equal(orderCall.record.requestedModel, "gpt-6-luna");
  assert.equal(translationCall.record.success, true); assert.equal(translationCall.record.requestedModel, "gpt-5.6-luna");
  assert.equal(textCalls, 2);
  assert.equal((await request("PUT", owner.cookie, { apiKey: "", enabled: false })).status, 200);
  assert.equal((await probe(owner.cookie)).status, 409); assert.equal(probeCalls, 1);
  await query("UPDATE system_settings SET setting_value='0' WHERE setting_key='api_openai_v1_probe_attempt' AND updated_by_staff_id=?", [owner.id]);
  probeEntered = Promise.withResolvers(); probeRelease = Promise.withResolvers();
  const staleProbe = probe(owner.cookie); await Promise.race([probeEntered.promise, new Promise((_, reject) => setTimeout(() => reject(new Error("probe did not start")), 8000))]);
  assert.equal((await request("PUT", owner.cookie, { apiKey: second, enabled: false })).status, 200);
  assert.equal((await request("PUT", owner.cookie, { apiKey: first, enabled: false })).status, 200);
  probeRelease.resolve(); assert.equal((await staleProbe).status, 409);
  result = await request("GET", owner.cookie); assert.equal(read(result).connection, null);
  assert.equal((await settings.getOpenAiModelCatalog()).catalog, null);
  const preserved = await aiSettings.getAiSettings();
  assert.equal(preserved.settings.orderModel, "gpt-6-luna"); assert.equal(preserved.settings.translationModel, "gpt-5.6-luna");
  assert.equal((await aiRequest("PUT", { revision: preserved.revision, settings: { ...preserved.settings, orderModel: "gpt-5.6-luna" } })).status, 400);
  assert.equal((await aiRequest("PUT", { revision: preserved.revision, settings: { ...preserved.settings, tableLimit: 12 } })).status, 200);
  assert.equal(probeCalls, 2);
  await query("UPDATE system_settings SET setting_value='0' WHERE setting_key='api_openai_v1_probe_attempt' AND updated_by_staff_id=?", [owner.id]);
  probeEntered = null; probeRelease = null;
  assert.equal((await probe(owner.cookie)).status, 200);
  result = await request("GET", owner.cookie); assert.equal(read(result).connection.status, "OK");
  await query("UPDATE system_settings SET setting_value='0' WHERE setting_key='api_openai_v1_probe_attempt' AND updated_by_staff_id=?", [owner.id]);
  probeFailure = true;
  await probe(owner.cookie);
  assert.equal((await settings.getOpenAiModelCatalog()).catalog, null);
  const failedGeneration = JSON.parse((await query("SELECT setting_value FROM system_settings WHERE setting_key='api_openai_v1_meta'"))[0].setting_value).keyGeneration;
  assert.equal((await query("SELECT status FROM ai_model_discovery_snapshots WHERE key_generation=?",[failedGeneration]))[0].status,"FAILED");
  assert.equal((await query("SELECT COUNT(*) n FROM ai_model_discoveries WHERE key_generation=?",[failedGeneration]))[0].n,0);
  assert.equal((await aiSettings.getAiSettings()).settings.orderModel, "gpt-6-luna");
  assert.equal((await request("DELETE", owner.cookie)).status, 200);
  result = await request("GET", owner.cookie); assert.equal(read(result).connection, null); assert.equal(read(result).configured, false);
  assert.equal((await settings.getOpenAiModelCatalog()).catalog, null);
  console.log("PASS owner probe: OFF exception, duplicate/rate limit, metadata concurrency and A-B-A key generation protection");
  console.log("PASS synthetic owner HTTP bridge: encryption, auth, enable/disable, rotation, tamper, deletion and safe audit");
} finally {
  globalThis.fetch = originalFetch;
  if (server) await new Promise(resolve => server.close(resolve));
  if (pool) await pool.end();
  if (fixture.length) {
    const rows = await query(`SELECT setting_value FROM system_settings WHERE setting_key='api_openai_v1_connection' AND updated_by_staff_id IN (${fixture.map(() => "?").join(",")})`, fixture.map(item => item.id));
    if (rows[0]) probeGenerations.add(JSON.parse(rows[0].setting_value).generation);
    for (const generation of probeGenerations) {
      await query("DELETE FROM ai_model_discoveries WHERE key_generation=?",[generation]);
      await query("DELETE FROM ai_model_discovery_snapshots WHERE key_generation=?",[generation]);
    }
  }
  if (fixture.length) await query(`DELETE FROM system_settings WHERE setting_key IN (${keys.map(() => "?").join(",")}) AND updated_by_staff_id IN (${fixture.map(() => "?").join(",")})`, [...keys, ...fixture.map(item => item.id)]);
  if (fixture.length) await query(`DELETE FROM system_settings WHERE setting_key LIKE 'ai_assistant_v1_%' AND updated_by_staff_id IN (${fixture.map(() => "?").join(",")})`, fixture.map(item => item.id));
  for (const item of fixture) {
    await query("DELETE FROM audit_logs WHERE staff_id=? AND entity_type='EXTERNAL_API'", [item.id]);
    await query("DELETE FROM audit_logs WHERE staff_id=? AND entity_type='AI_SETTINGS'", [item.id]);
    if (item.session) await query("DELETE FROM staff_sessions WHERE staff_session_id=? AND staff_id=?", [item.session, item.id]);
    if (item.trust) await query("DELETE FROM program_trust_tokens WHERE token_id=? AND enrolled_by_staff_id=?", [item.trust, item.id]);
    await query("DELETE FROM admin_security_owners WHERE staff_id=?", [item.id]);
    await query("DELETE FROM staff WHERE staff_id=? AND name=?", [item.id, tag]);
  }
  if (previousMaster === undefined) delete process.env.TDK_API_ENCRYPTION_KEY; else process.env.TDK_API_ENCRYPTION_KEY = previousMaster;
  console.log("TEST synthetic cleanup", { staffIds: fixture.map(item => item.id), tag });
  await direct.end();
}
