import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { register } from "node:module";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import "next/dist/server/node-environment-baseline.js";
import { createRequestStoreForAPI } from "next/dist/server/async-storage/request-store.js";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external.js";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external.js";
import { NextRequest } from "next/server.js";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
assert.notEqual(process.env.AI_ASSISTANT_PAID_TEST_ENABLED, "true");
process.env.NODE_ENV = "test";
const base = new URL("http://localhost:3000");
const health = await (await fetch(new URL("/api/db-test", base), { signal: AbortSignal.timeout(10000) })).json();
assert.equal(health.result[0].database_name, "TDK_POS_TEST");
const options = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 };
const direct = await mysql.createConnection(options);
const isolated = await mysql.createConnection(options);
const hash = value => createHash("sha256").update(value).digest("hex");
const originalFetch = globalThis.fetch;
const originalMaster = process.env.TDK_API_ENCRYPTION_KEY;
const temporaryTables = ["system_settings", "audit_logs", "ai_model_discoveries", "ai_model_discovery_snapshots"];
const protectedTables = [...temporaryTables, "staff", "staff_sessions", "program_trust_tokens", "admin_security_owners",
  "ai_models", "ai_model_prices", "ai_usage_requests", "ai_assistant_policy", "ai_cost_reservations", "ai_dispatch_requests"];
const retiredFields = ["cardIssuer", "cardAlias", "cardLast4", "billingMemo"];
const infoFields = ["loginMethod", "loginId", "organization", "project", "keyName"];
const retiredKeys = retiredFields.map(field => `api_openai_v1_info_${field}`);
const query = async (sql, values = []) => (await isolated.execute(sql, values))[0];
const readRetired = () => query("SELECT * FROM system_settings WHERE setting_key IN (?,?,?,?) ORDER BY setting_key", retiredKeys);
const encryptedRows = () => query("SELECT * FROM system_settings WHERE setting_key LIKE 'api_openai_v1_secret_%' ORDER BY setting_key");
const snapshot = async () => {
  const result = {};
  for (const table of protectedTables) {
    const [rows] = await direct.query(`SELECT * FROM \`${table}\``);
    result[table] = hash(JSON.stringify(rows.map(row => JSON.stringify(row)).sort()));
  }
  return result;
};
const isolatedConnection = {
  query: isolated.query.bind(isolated), execute: isolated.execute.bind(isolated),
  beginTransaction: isolated.beginTransaction.bind(isolated), commit: isolated.commit.bind(isolated), rollback: isolated.rollback.bind(isolated), release() {},
};
const tag = `NOBC${randomBytes(6).toString("hex")}`;
let staffId, trustId, sessionId, before, modelListCalls = 0;
try {
  for (const connection of [direct, isolated]) assert.equal((await connection.query("SELECT DATABASE() AS name"))[0][0].name, "TDK_POS_TEST");
  before = await snapshot();
  for (const table of temporaryTables) {
    await isolated.query(`CREATE TEMPORARY TABLE \`no_billing_${table}\` LIKE \`${table}\``);
    await isolated.query(`ALTER TABLE \`no_billing_${table}\` RENAME TO \`${table}\``);
  }
  [{ insertId: staffId }] = await direct.execute("INSERT INTO staff(staff_code,name,role,is_active,admin_enabled,security_password_hash) VALUES (?,?,'MANAGER',1,1,'synthetic')", [tag, tag]);
  await direct.execute("INSERT INTO admin_security_owners(staff_id) VALUES (?)", [staffId]);
  const trust = randomBytes(32).toString("base64url"), session = `admin.${randomBytes(32).toString("base64url")}`;
  [{ insertId: trustId }] = await direct.execute("INSERT INTO program_trust_tokens(program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)", [hash(trust), staffId]);
  [{ insertId: sessionId }] = await direct.execute("INSERT INTO staff_sessions(staff_id,trust_token_id,session_token_hash,session_type,status,owner_reauthenticated_at) VALUES (?,?,?,'ADMIN','ACTIVE',CURRENT_TIMESTAMP)", [staffId, trustId, hash(session)]);
  const cookie = `tdk_admin_session=${session}; tdk_adm_trust_${trustId}=${trust}`;

  // A separate test-process key only encrypts synthetic data in connection-local temporary tables.
  const testKey = `sk-test-${randomBytes(50).toString("hex")}-t123`;
  process.env.TDK_API_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  globalThis.__tdkonMysqlPool = { query: isolatedConnection.query, execute: isolatedConnection.execute, getConnection: async () => isolatedConnection };
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), "https://api.openai.com/v1/models", "unexpected external request");
    assert.equal(init.method, "GET");
    assert.equal(init.headers.Authorization, `Bearer ${testKey}`);
    modelListCalls++;
    return Response.json({ data: [{ id: "gpt-6-luna" }, { id: "gpt-5.6-luna" }] });
  };
  register("./qr-promotion-test-loader.mjs", import.meta.url);
  const [route, probe, settings, crypto, aiSettings, paid] = await Promise.all([
    import("../src/app/api/admin/security/openai/route.ts"), import("../src/app/api/admin/security/openai/test/route.ts"),
    import("../src/lib/openai-api-settings.ts"), import("../src/lib/openai-key-crypto.ts"), import("../src/lib/ai-settings.ts"),
    import("../src/lib/ai-assistant-call-mock.ts"),
  ]);
  const invoke = async (method, body, { authentic = true, secure = true, path = "/api/admin/security/openai" } = {}) => {
    const url = new URL(path, "https://example.test");
    const request = new NextRequest(url, { method, headers: { host: url.host, origin: url.origin,
      ...(authentic ? { cookie } : {}), ...(secure ? { "x-tdk-verified-https": "1" } : {}), "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    const handler = path.endsWith("/test") ? probe.POST : route[method];
    const response = await workAsyncStorage.run({ route: path }, () => workUnitAsyncStorage.run(createRequestStoreForAPI(request, url), () => handler(request)));
    return { status: response.status, data: await response.json() };
  };
  const emptyInfo = Object.fromEntries(infoFields.map(field => [field, ""]));
  const reference = { loginMethod: "Google", loginId: "synthetic@example.invalid", organization: "Test organization", project: "Test project", keyName: "Test key" };
  const empty = await invoke("GET");
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.data.info, emptyInfo);
  assert.equal(empty.data.configured, false);
  assert.equal((await invoke("GET", null, { authentic: false })).status, 401);
  const registerInput = { apiKey: testKey, enabled: false, revision: empty.data.revision, info: reference };
  assert.equal((await invoke("PUT", registerInput, { secure: false })).status, 403);
  const registered = await invoke("PUT", registerInput);
  assert.equal(registered.status, 200);
  assert.equal(registered.data.configured, true);
  assert.equal(registered.data.maskedKey, "••••••••t123");
  assert.deepEqual(registered.data.info, reference);
  assert.deepEqual(await readRetired(), []);
  const ciphertext = await encryptedRows();
  assert.ok(ciphertext.length > 0);
  assert.equal(crypto.decryptOpenAiKey(ciphertext.map(row => row.setting_value).join(""), crypto.readApiEncryptionKey()), testKey);
  assert.ok(!JSON.stringify(registered.data).includes(testKey));

  // Represent settings created by an older version with no real card data.
  for (const [index, key] of retiredKeys.entries()) await isolated.execute("INSERT INTO system_settings(setting_key,setting_value,updated_by_staff_id) VALUES (?,?,?)", [key, `legacy-synthetic-${index}`, staffId]);
  const legacy = await readRetired();
  const hidden = await invoke("GET");
  assert.deepEqual(hidden.data.info, reference);
  assert.ok(!JSON.stringify(hidden.data).includes("legacy-synthetic-"));
  const changed = { ...reference, project: "Updated project" };
  const edited = await invoke("PUT", { apiKey: "", enabled: false, revision: hidden.data.revision, info: changed });
  assert.equal(edited.status, 200);
  assert.deepEqual(edited.data.info, changed);
  assert.deepEqual(await readRetired(), legacy);
  assert.deepEqual(await encryptedRows(), ciphertext);
  for (const field of retiredFields) {
    assert.equal((await invoke("PUT", { apiKey: "", enabled: false, revision: edited.data.revision, info: { ...changed, [field]: "synthetic" } })).status, 400);
  }
  assert.equal((await invoke("PUT", { apiKey: "", enabled: false, revision: hidden.data.revision, info: reference })).status, 409);
  const tested = await invoke("POST", null, { path: "/api/admin/security/openai/test" });
  assert.equal(tested.status, 200);
  assert.equal(tested.data.status, "OK");
  assert.equal(modelListCalls, 1);
  assert.deepEqual((await settings.getOpenAiModelCatalog()).catalog.ids, ["gpt-6-luna", "gpt-5.6-luna"]);
  const enabled = await invoke("PUT", { apiKey: "", enabled: true, revision: edited.data.revision, info: changed });
  assert.equal(enabled.status, 200);
  assert.equal(enabled.data.enabled, true);
  const context = await settings.getEnabledOpenAiModelContext();
  assert.equal(context.key, testKey);
  assert.equal(context.keyGeneration, 1);
  assert.deepEqual(context.modelIds, ["gpt-6-luna", "gpt-5.6-luna"]);
  const disabled = await invoke("PUT", { apiKey: "", enabled: false, revision: enabled.data.revision, info: changed });
  assert.equal(disabled.status, 200);
  assert.equal(disabled.data.enabled, false);
  assert.equal(await settings.getEnabledOpenAiApiKey(), null);
  assert.deepEqual(await encryptedRows(), ciphertext);
  assert.deepEqual(await readRetired(), legacy);
  assert.equal(disabled.data.connection.status, "OK");
  const logs = await query("SELECT action_type,description FROM audit_logs ORDER BY audit_log_id");
  assert.deepEqual(logs.map(row => row.action_type), ["API_REGISTER", "API_INFO_UPDATE", "API_INFO_UPDATE", "API_ENABLE", "API_DISABLE"]);
  assert.ok(!JSON.stringify(logs).includes(testKey) && !JSON.stringify(logs).includes("legacy-synthetic-"));
  assert.equal(paid.isOwnerModelTestEnabled(), false);
  const runtime = await aiSettings.getAiRuntimeSettings();
  assert.equal(runtime.orderAvailable, false);
  assert.equal(runtime.translationAvailable, false);
  console.log("PASS isolated actual TEST DB registration and edit without billing, rejected retired fields, legacy rows preserved, encryption, mask, audit, enable/disable, mocked model list");

  globalThis.fetch = originalFetch;
  // The running TEST server remains untouched. Read the actual owner-protected endpoints.
  const paths = ["/api/admin/security/openai", "/api/admin/ai/models", "/api/admin/ai/settings", "/api/admin/ai/assistant-policy", "/api/admin/ai/costs?view=usage"];
  const live = await Promise.all(paths.map(async path => {
    const response = await fetch(new URL(path, base), { headers: { cookie }, cache: "no-store", signal: AbortSignal.timeout(20000) });
    assert.equal(response.status, 200, path);
    return response.json();
  }));
  assert.deepEqual(Object.keys(live[0].info).sort(), [...infoFields].sort());
  assert.equal(live[2].paidModelTestEnabled, false);
  assert.equal(live[2].orderAvailable, false);
  assert.equal(live[2].translationAvailable, false);
  assert.equal(live[3].enforcement, "NOT_ENFORCED");
  assert.equal(live[4].success, true);
  console.log("PASS actual TEST ADM owner API read, AI model/settings/policy and usage summary; paid service blocked");

  await withPromotionChrome({ base, cookie, viewport: { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false }, commandTimeoutMs: 30000 },
    async ({ navigate, evaluate, wait, button, click, setViewport, send }) => {
      const card = '[...document.querySelectorAll("h2")].find(e=>e.textContent.trim()==="OpenAI API")?.closest("section")';
      const dialog = 'document.querySelector(\'[aria-labelledby="openai-edit-title"]\')';
      const absent = `!/(결제 정보|카드사|카드 별칭|카드번호 마지막 4자리|결제 메모)/.test((${card})?.innerText??"")`;
      await navigate("/tdkadm/security/api");
      await wait(`${card}?.innerText.includes("API 키 등록 상태")`, "actual OpenAI API card");
      assert.ok(await evaluate(absent));
      await click(button("수정", card));
      await wait(`${dialog}?.innerText.includes("새로운 API 키")`, "actual edit dialog");
      assert.ok(await evaluate(absent));
      await click(button("취소", dialog));

      // Both browser states use safe responses previously verified by the real route above.
      // The browser submission is intercepted locally. It cannot change real API settings.
      const mockApi = `(() => {
        let state=${JSON.stringify(empty.data)};
        const registered=${JSON.stringify(registered.data)};
        const originalFetch=window.fetch.bind(window);
        window.__billingWrites=[];
        window.__billingErrors=[];
        window.addEventListener("error",event=>window.__billingErrors.push(String(event.message)));
        window.addEventListener("unhandledrejection",event=>window.__billingErrors.push(String(event.reason)));
        window.fetch=(input, options={})=>{
          const url=new URL(typeof input==="string"?input:input.url,location.href);
          if(url.pathname!=="/api/admin/security/openai")return originalFetch(input,options);
          if(options.method==="PUT"){
            const body=JSON.parse(options.body);window.__billingWrites.push(body);
            state={...registered,info:body.info,enabled:body.enabled,revision:state.revision+1};
          } else if(options.method&&options.method!=="GET") throw Error("Unexpected write");
          return Promise.resolve(new Response(JSON.stringify(state),{status:200,headers:{"Content-Type":"application/json"}}));
        };
      })()`;
      await send("Page.addScriptToEvaluateOnNewDocument", { source: mockApi });
      await navigate("/tdkadm/security/api?billing-removal-test=1");
      await wait(`${card}?.innerText.includes("미등록") && ${card}?.innerText.includes("API 키 등록 상태")`, "registration state");
      // Next development may install its own fetch wrapper during hydration.
      // Install after the page is mounted as well, before performing any writes.
      await evaluate(mockApi);
      assert.equal(await evaluate("window.__billingWrites.length"), 0);
      await send("Network.setBlockedURLs", { urls: [`${base.origin}/api/admin/security/openai*`] });
      await click(button("수정", card));
      await wait(`${dialog}?.innerText.includes("새로운 API 키")`, "registration dialog");
      const fields = await evaluate(`[...(${dialog}).querySelectorAll("legend")].map(e=>e.innerText)`);
      assert.deepEqual(fields, ["계정 정보", "API 정보"]);
      assert.ok(await evaluate(absent));
      await evaluate(`(${dialog}).querySelector('input[type=password]').focus()`);
      await send("Input.insertText", { text: testKey });
      await click(button("저장", dialog));
      await wait(`${card}?.innerText.includes("••••••••t123") && !(${dialog})`, "simulated registration response");
      assert.deepEqual((await evaluate("Object.keys(window.__billingWrites[0].info).sort()")), [...infoFields].sort());
      assert.equal(await evaluate("window.__billingWrites[0].apiKey.length"), testKey.length);
      assert.ok(await evaluate(absent));
      await setViewport({ width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await wait("document.documentElement.clientWidth===390 || innerWidth===390", "mobile viewport");
      await click(button("수정", card));
      await wait(`${dialog}?.innerText.includes("기존 API 키 삭제")`, "registered mobile edit");
      assert.ok(await evaluate(absent));
      const layout = await evaluate(`(() => { const e=${dialog},r=e.getBoundingClientRect();const buttons=[...e.querySelectorAll('button')].filter(b=>['저장','취소'].includes(b.textContent.trim()));return {viewport:document.documentElement.clientWidth,documentWidth:document.documentElement.scrollWidth,left:r.left,right:r.right,overflow:e.scrollWidth>e.clientWidth+2,buttons:buttons.length};})()`);
      assert.ok(layout.left >= 0 && layout.right <= layout.viewport + 2 && layout.documentWidth <= layout.viewport + 2 && !layout.overflow && layout.buttons === 2, JSON.stringify(layout));
      await evaluate(`[...(${dialog}).querySelectorAll('label')].find(e=>e.textContent.includes('프로젝트 이름')).querySelector('input').focus()`);
      await send("Input.insertText", { text: "Mobile edit" });
      await click(button("저장", dialog));
      await wait(`!(${dialog}) && ${card}?.innerText.includes("Mobile edit")`, "simulated edit response");
      assert.deepEqual(await evaluate("Object.keys(window.__billingWrites[1].info).sort()"), [...infoFields].sort());
      assert.equal(await evaluate("window.__billingWrites[1].apiKey"), "");
      assert.equal(await evaluate("window.__billingWrites.length"), 2);
      assert.ok(await evaluate(absent));
      assert.deepEqual(await evaluate("window.__billingErrors"), []);
      console.log("PASS authenticated actual ADM PC/mobile detail and dialog, synthetic registration/edit browser payloads, responsive layout");
    });
} finally {
  globalThis.fetch = originalFetch;
  if (originalMaster === undefined) delete process.env.TDK_API_ENCRYPTION_KEY;
  else process.env.TDK_API_ENCRYPTION_KEY = originalMaster;
  await isolated.end();
  try {
    if (sessionId) await direct.execute("DELETE FROM staff_sessions WHERE staff_session_id=? AND staff_id=?", [sessionId, staffId]);
    if (trustId) await direct.execute("DELETE FROM program_trust_tokens WHERE token_id=? AND enrolled_by_staff_id=?", [trustId, staffId]);
    if (staffId) {
      await direct.execute("DELETE FROM admin_security_owners WHERE staff_id=?", [staffId]);
      await direct.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
    }
    if (before) {
      assert.deepEqual(await snapshot(), before);
      console.log(`PASS cleanup; ${protectedTables.length} protected TEST DB table hashes equal`);
    }
  } finally { await direct.end(); }
}
