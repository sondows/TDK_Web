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
const direct = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
const query = async (sql, args = []) => (await direct.execute(sql, args))[0];
const tag = `AI2A${randomBytes(5).toString("hex")}`, hash = value => createHash("sha256").update(value).digest("hex");
const fixtures = []; let server, pool;
const oldMaster = process.env.TDK_API_ENCRYPTION_KEY;
let syntheticOpenAi = false;
try {
  assert.equal((await query("SELECT DATABASE() AS name"))[0].name, "TDK_POS_TEST");
  assert.equal((await (await fetch("http://localhost:3000/api/db-test", { signal: AbortSignal.timeout(10000) })).json()).result[0].database_name, "TDK_POS_TEST");
  assert.equal((await query("SELECT COUNT(*) AS n FROM system_settings WHERE setting_key LIKE 'ai_assistant_v1_%'"))[0].n, 0, "Existing AI settings cannot be modified by tests");
  const openAiBefore = await query("SELECT setting_key,setting_value,updated_at FROM system_settings WHERE setting_key LIKE 'api_openai_v1_%' ORDER BY setting_key");
  async function person(owner) {
    const id = Number((await query("INSERT INTO staff (staff_code,name,role,is_active,admin_enabled,security_password_hash) VALUES (?,?,'MANAGER',1,1,?)", [tag + fixtures.length, tag, owner ? "synthetic-hash" : null])).insertId);
    const item = { id }; fixtures.push(item);
    if (owner) await query("INSERT INTO admin_security_owners (staff_id) VALUES (?)", [id]);
    const trust = randomBytes(32).toString("base64url"), token = `admin.${randomBytes(32).toString("base64url")}`;
    item.trust = Number((await query("INSERT INTO program_trust_tokens(program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)", [hash(trust), id])).insertId);
    item.session = Number((await query("INSERT INTO staff_sessions(staff_id,trust_token_id,session_token_hash,session_type,status,owner_reauthenticated_at) VALUES (?,?,?,'ADMIN','ACTIVE',CURRENT_TIMESTAMP)", [id, item.trust, hash(token)])).insertId);
    return { id, cookie: `tdk_admin_session=${token}; tdk_adm_trust_${item.trust}=${trust}` };
  }
  const owner = await person(true), owner2 = await person(true), employee = await person(false);
  const actualGet = async cookie => fetch("http://localhost:3000/api/admin/ai/settings", { headers: { cookie }, signal: AbortSignal.timeout(20000), cache: "no-store" });
  assert.equal((await actualGet(owner.cookie)).status, 200);
  assert.equal((await actualGet(employee.cookie)).status, 403);
  console.log("PASS existing TEST server: owner read and non-owner denial");
  register("./qr-promotion-test-loader.mjs", import.meta.url);
  const [route, service, connection] = await Promise.all([import("../src/app/api/admin/ai/settings/route.ts"), import("../src/lib/ai-settings.ts"), import("../src/db/index.ts")]);
  pool = connection.pool;
  server = createServer(async (req, res) => {
    try {
      if (req.socket.remoteAddress !== "127.0.0.1") { res.writeHead(403).end(); return; }
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      const url = new URL(req.url, `http://${req.headers.host}`), headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) if (typeof value === "string") headers.set(key, value);
      headers.set("x-tdk-local-dev", "1");
      const request = new NextRequest(url, { method: req.method, headers, ...(["GET", "HEAD"].includes(req.method) ? {} : { body: Buffer.concat(chunks).toString("utf8") || undefined }) });
      const response = await workAsyncStorage.run({ route: url.pathname }, () => workUnitAsyncStorage.run(createRequestStoreForAPI(request, url), () => route[req.method](request)));
      res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(await response.text());
    } catch { res.writeHead(500).end(); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function call(method, cookie, body, origin = base) {
    const response = await fetch(`${base}/api/admin/ai/settings`, { method, headers: { ...(cookie ? { cookie } : {}), ...(method === "GET" ? {} : { origin, "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(10000) });
    return { status: response.status, data: await response.json() };
  }
  assert.equal((await call("GET", "")).status, 401);
  assert.equal((await call("GET", employee.cookie)).status, 403);
  const initial = await call("GET", owner.cookie); assert.equal(initial.status, 200);
  assert.equal(initial.data.settings.orderEnabled, false); assert.equal(initial.data.settings.orderDailyWon, null);
  assert.equal(initial.data.budgetEnforcementReady, false);
  assert.deepEqual(initial.data.modelOptions.map(model => model.id).sort(), ["gpt-5.6-luna", "gpt-6-luna"]);
  assert.ok(initial.data.modelOptions.every(model => !model.orderSelectable && !model.translationSelectable &&
    model.orderReasons.includes("API_ACCESS_UNCONFIRMED") && model.translationReasons.includes("API_ACCESS_UNCONFIRMED") &&
    !model.orderReasons.includes("SAFETY_CAPS_UNSET") && !model.orderReasons.includes("PRICE_CAP_EXCEEDED")));
  const defaultSettings = initial.data.settings;
  assert.equal((await call("PUT", owner.cookie, { revision: 0, settings: { ...defaultSettings, orderModel: "mock-text" } })).status, 400);
  for (const invalid of [{ entranceLimit: -1 }, { customerChars: 1.5 }, { orderDailyWon: -1 }, { totalMonthlyWon: 0.5 }, { orderTimeout: 9999 }]) {
    assert.equal((await call("PUT", owner.cookie, { revision: 0, settings: { ...defaultSettings, ...invalid } })).status, 400);
  }
  assert.equal((await call("PUT", owner.cookie, { revision: 0, settings: defaultSettings }, "http://example.invalid")).status, 403);
  const changed = { ...defaultSettings, orderEnabled: true, translationEnabled: true, entranceLimit: 8, orderDailyWon: 0, totalMonthlyWon: 50000, orderReasoningEffort:"none" };
  const saved = await call("PUT", owner.cookie, { revision: 0, settings: changed });
  assert.equal(saved.status, 200); assert.equal(saved.data.settings.orderDailyWon, 0); assert.equal(saved.data.settings.orderMonthlyWon, null);
  assert.equal(saved.data.settings.orderReasoningEffort,"none");
  assert.equal((await call("PUT", employee.cookie, { revision: saved.data.revision, settings: changed })).status, 403);
  const runtime = await service.getAiRuntimeSettings();
  if (openAiBefore.length === 0) assert.equal(runtime.apiReady, false);
  assert.equal(runtime.orderAvailable, false); assert.equal(runtime.translationAvailable, false); assert.equal(runtime.budgetEnforcementReady, false);
  if (openAiBefore.length === 0) {
    process.env.TDK_API_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    const openai = await import("../src/lib/openai-api-settings.ts");
    const { EMPTY_OPENAI_INFO } = await import("../src/lib/openai-management-model.ts");
    syntheticOpenAi = true;
    await openai.saveOpenAiSettings({ apiKey: `sk-test-${"z".repeat(60)}`, enabled: false, revision: 0, info: EMPTY_OPENAI_INFO }, owner.id);
    assert.equal((await service.getAiRuntimeSettings()).apiReady, false);
    await openai.saveOpenAiSettings({ apiKey: "", enabled: true, revision: 1, info: EMPTY_OPENAI_INFO }, owner.id);
    const allowedKeyRuntime = await service.getAiRuntimeSettings();
    assert.equal(allowedKeyRuntime.apiReady, true);
    assert.equal(allowedKeyRuntime.orderAvailable, false); assert.equal(allowedKeyRuntime.translationAvailable, false);
    await openai.deleteOpenAiSettings(owner.id, 2);
    await query("DELETE FROM system_settings WHERE setting_key LIKE 'api_openai_v1_%' AND updated_by_staff_id=?", [owner.id]);
    syntheticOpenAi = false;
  }
  const revision = saved.data.revision;
  const races = await Promise.all([[owner.cookie, 15], [owner2.cookie, 20]].map(([cookie, count]) => call("PUT", cookie,
    { revision, settings: { ...changed, tableLimit: count } })));
  assert.deepEqual(races.map(value => value.status).sort(), [200, 409]);
  const latest = await call("GET", owner.cookie); assert.ok([15, 20].includes(latest.data.settings.tableLimit));
  assert.ok(JSON.stringify(openAiBefore) === JSON.stringify(await query("SELECT setting_key,setting_value,updated_at FROM system_settings WHERE setting_key LIKE 'api_openai_v1_%' ORDER BY setting_key")));
  const audits = await query("SELECT staff_id,action_type,description FROM audit_logs WHERE staff_id IN (?,?,?) AND entity_type='AI_SETTINGS' ORDER BY audit_log_id", fixtures.map(item => item.id));
  assert.equal(audits.length, 2); assert.ok(audits.every(row => row.action_type === "AI_SETTINGS_UPDATE" && row.description === "SUCCESS"));
  console.log("PASS AI settings: owner auth, defaults, invalid input, cost null/zero, fail-closed runtime, independent key store and two-owner conflict");
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  if (pool) await pool.end();
  if (fixtures.length) await query(`DELETE FROM system_settings WHERE setting_key LIKE 'ai_assistant_v1_%' AND updated_by_staff_id IN (${fixtures.map(() => "?").join(",")})`, fixtures.map(item => item.id));
  if (syntheticOpenAi && fixtures.length) await query("DELETE FROM system_settings WHERE setting_key LIKE 'api_openai_v1_%' AND updated_by_staff_id=?", [fixtures[0].id]);
  for (const item of fixtures) {
    await query("DELETE FROM audit_logs WHERE staff_id=? AND entity_type='AI_SETTINGS'", [item.id]);
    await query("DELETE FROM audit_logs WHERE staff_id=? AND entity_type='EXTERNAL_API'", [item.id]);
    if (item.session) await query("DELETE FROM staff_sessions WHERE staff_session_id=? AND staff_id=?", [item.session, item.id]);
    if (item.trust) await query("DELETE FROM program_trust_tokens WHERE token_id=? AND enrolled_by_staff_id=?", [item.trust, item.id]);
    await query("DELETE FROM admin_security_owners WHERE staff_id=?", [item.id]);
    await query("DELETE FROM staff WHERE staff_id=? AND name=?", [item.id, tag]);
  }
  if (oldMaster === undefined) delete process.env.TDK_API_ENCRYPTION_KEY; else process.env.TDK_API_ENCRYPTION_KEY = oldMaster;
  console.log("TEST synthetic cleanup", { tag, staffIds: fixtures.map(item => item.id) });
  await direct.end();
}
