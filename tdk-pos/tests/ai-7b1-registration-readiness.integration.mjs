import assert from "node:assert/strict";
import { createHash, randomBytes, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { createServer as createHttpsServer, request as httpsRequest } from "node:https";
import { checkServerIdentity } from "node:tls";
import { register } from "node:module";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import "next/dist/server/node-environment-baseline.js";
import { createRequestStoreForAPI } from "next/dist/server/async-storage/request-store.js";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external.js";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external.js";
import { NextRequest } from "next/server.js";
import ingress from "../kds-ingress.cjs";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
assert.equal(process.env.NODE_ENV, "development");
assert.equal(process.env.AI_ASSISTANT_PAID_TEST_ENABLED, "false");
assert.ok(/^[a-f0-9]{64}$/i.test(process.env.TDK_API_ENCRYPTION_KEY ?? ""), "TEST master key format invalid");
assert.ok(/^[a-f0-9]{64}$/i.test(process.env.TDK_TEST_HTTPS_PROXY_SECRET ?? ""), "TEST proxy secret format invalid");
const liveHttps = process.argv.includes("--live-https");
const liveCredentialWrite = process.argv.includes("--live-credential-write");
assert.ok(!liveCredentialWrite || liveHttps, "Live synthetic writes require TEST HTTPS");
const credentialScope = "setting_key LIKE 'api#_openai#_v1#_%' ESCAPE '#'";
const configuredOrigin = new URL(process.env.TDK_TEST_HTTPS_ORIGIN);
const base = liveHttps ? configuredOrigin : new URL("http://localhost:3000");
const directory = join(process.env.LOCALAPPDATA, "TDKON", "DevHttps");
const ca = new X509Certificate(readFileSync(join(directory, "root-ca.cer"))).toString();
const pfx = readFileSync(join(directory, "server.pfx"));
const passphrase = readFileSync(join(directory, "pfx-password.txt"), "utf8").trim();
const secret = process.env.TDK_TEST_HTTPS_PROXY_SECRET;
const master = process.env.TDK_API_ENCRYPTION_KEY;

function call(url, { method = "GET", headers = {}, body, loopback = false } = {}) {
  return new Promise((resolve, reject) => {
    const secure = url.protocol === "https:", transport = secure ? httpsRequest : httpRequest;
    const request = transport({ hostname: loopback ? "127.0.0.1" : url.hostname, port: url.port, path: url.pathname + url.search,
      method, headers: { host: url.host, ...headers, ...(body ? { "content-type": "application/json" } : {}) }, timeout: 20000,
      ...(secure ? { ca, rejectUnauthorized: true, checkServerIdentity: (_host, certificate) => checkServerIdentity(url.hostname, certificate) } : {}) }, response => {
      const chunks = [];
      response.on("data", chunk => chunks.push(chunk));
      response.on("end", () => {
        try { resolve({ status: response.statusCode, data: JSON.parse(Buffer.concat(chunks).toString("utf8")) }); }
        catch { reject(Error(`Unexpected response status ${response.statusCode}`)); }
      });
    });
    request.on("error", reject);
    request.on("timeout", () => request.destroy(Error("TEST HTTP timeout")));
    request.end(body ? JSON.stringify(body) : undefined);
  });
}
const health = await call(new URL("/api/db-test", base));
assert.equal(health.status, 200);
assert.equal(health.data.result[0].database_name, "TDK_POS_TEST");
const options = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 };
register("./qr-promotion-test-loader.mjs", import.meta.url);
const db = await mysql.createConnection(options);
const hash = value => createHash("sha256").update(value).digest("hex");
const protectedTables = ["system_settings", "audit_logs", "staff", "staff_sessions", "program_trust_tokens", "admin_security_owners",
  "admin_auth_attempts", "ai_models", "ai_model_prices", "ai_model_discoveries", "ai_model_discovery_snapshots", "ai_usage_requests", "ai_assistant_policy", "ai_cost_reservations", "ai_dispatch_requests"];
const snapshot = async () => {
  const result = {};
  for (const table of protectedTables) {
    const [rows] = await db.query(`SELECT * FROM \`${table}\``);
    result[table] = hash(JSON.stringify(rows.map(row => JSON.stringify(row)).sort()));
  }
  return result;
};
const tag = `B1AI${randomBytes(6).toString("hex")}`;
const loginId = tag.toLowerCase();
const pin = String(100000 + randomBytes(3).readUIntBE(0, 3) % 900000);
const password = `Synthetic!${randomBytes(16).toString("hex")}`;
const originalFetch = globalThis.fetch;
let staffId, ordinaryId, trustId, sessionId, ordinaryTrustId, ordinarySessionId, before, liveFixtureStarted;
const listen = server => new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => resolve(server.address().port));
});
const close = server => new Promise(resolve => { if (server?.listening) server.close(resolve); else resolve(); });

async function verifyIsolatedSave(cookie, ordinaryCookie) {
  const connection = await mysql.createConnection(options);
  let app, proxy;
  try {
    assert.equal((await connection.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
    for (const table of ["system_settings", "audit_logs"]) {
      await connection.query(`CREATE TEMPORARY TABLE \`b1_${table}\` LIKE \`${table}\``);
      await connection.query(`ALTER TABLE \`b1_${table}\` RENAME TO \`${table}\``);
    }
    const isolated = { query: connection.query.bind(connection), execute: connection.execute.bind(connection), beginTransaction: connection.beginTransaction.bind(connection),
      commit: connection.commit.bind(connection), rollback: connection.rollback.bind(connection), release() {} };
    globalThis.__tdkonMysqlPool = { query: isolated.query, execute: isolated.execute, getConnection: async () => isolated };
    globalThis.fetch = async () => { throw Error("External fetch disabled for registration test"); };
    const route = await import("../src/app/api/admin/security/openai/route.ts");
    const crypto = await import("../src/lib/openai-key-crypto.ts");
    const { getEnabledOpenAiApiKey } = await import("../src/lib/openai-api-settings.ts");
    let origin;
    app = createHttpServer(async (req, res) => {
      try {
        ingress.prepareKdsIngressHeaders(req, { publicHost: "tdkon.myasustor.com", appBindHost: "127.0.0.1" });
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const url = new URL(req.url, origin);
        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers)) if (typeof value === "string") headers.set(key, value);
        const request = new NextRequest(url, { method: req.method, headers, ...(req.method === "GET" ? {} : { body: Buffer.concat(chunks).toString("utf8") }) });
        const response = await workAsyncStorage.run({ route: url.pathname }, () => workUnitAsyncStorage.run(createRequestStoreForAPI(request, url), () => route[req.method](request)));
        res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
      } catch { res.writeHead(500, { "Content-Type": "application/json" }).end('{"success":false}'); }
    });
    const appPort = await listen(app);
    proxy = createHttpsServer({ pfx, passphrase, minVersion: "TLSv1.2" }, (req, res) => {
      const headers = ingress.prepareTestHttpsProxyHeaders(req, origin, secret);
      if (!headers) { res.writeHead(421, { "Content-Type": "application/json" }).end('{"success":false}'); return; }
      const upstream = httpRequest({ hostname: "127.0.0.1", port: appPort, path: req.url, method: req.method, headers }, reply => {
        res.writeHead(reply.statusCode, reply.headers); reply.pipe(res);
      });
      upstream.on("error", () => res.writeHead(502).end());
      req.pipe(upstream);
    });
    origin = new URL(`${configuredOrigin.protocol}//${configuredOrigin.hostname}:${await listen(proxy)}`);
    process.env.TDK_TEST_HTTPS_ORIGIN = origin.origin;
    const path = "/api/admin/security/openai", endpoint = new URL(path, origin);
    const request = (method, body, options = {}) => call(endpoint, { method, body, loopback: true, headers: { cookie, origin: origin.origin, ...options } });
    const info = { loginMethod: "Google", loginId: "synthetic@example.invalid", organization: "Test", project: "Test", keyName: "Synthetic" };
    const syntheticKey = `sk-test-${randomBytes(32).toString("hex")}-t123`;
    const input = { apiKey: syntheticKey, enabled: true, revision: 0, info };
    const initial = await request("GET");
    assert.equal(initial.status, 200);
    assert.equal(initial.data.masterKeyConfigured, true);
    assert.equal(initial.data.configured, false);
    assert.equal((await request("PUT", input, { cookie: ordinaryCookie })).status, 403);
    assert.equal((await request("PUT", input, { cookie: "" })).status, 401);
    assert.equal((await request("PUT", input, { origin: "https://other.example" })).status, 403);
    assert.equal((await request("PUT", input, { host: "other.example" })).status, 421);
    const direct = await call(new URL(path, `http://127.0.0.1:${appPort}`), { method: "PUT", body: input, headers: { cookie, origin: origin.origin, host: origin.host, "x-tdk-verified-https": "1", "x-tdk-test-https-proxy-secret": "0".repeat(64) } });
    assert.equal(direct.status, 403);
    delete process.env.TDK_API_ENCRYPTION_KEY;
    assert.equal((await request("PUT", input)).status, 400);
    process.env.TDK_API_ENCRYPTION_KEY = master;
    const stored = await request("PUT", input);
    assert.equal(stored.status, 200);
    assert.equal(stored.data.masterKeyConfigured, true);
    assert.equal(stored.data.maskedKey, "••••••••t123");
    assert.equal(stored.data.enabled, true);
    assert.ok(!JSON.stringify(stored.data).includes(syntheticKey));
    const [rows] = await connection.query("SELECT setting_key,setting_value FROM system_settings ORDER BY setting_key");
    assert.ok(!JSON.stringify(rows).includes(syntheticKey));
    const encrypted = rows.filter(row => row.setting_key.startsWith("api_openai_v1_secret_")).map(row => row.setting_value).join("");
    assert.equal(crypto.decryptOpenAiKey(encrypted, crypto.readApiEncryptionKey()), syntheticKey);
    assert.equal(await getEnabledOpenAiApiKey(), syntheticKey);
    const modified = await request("PUT", { apiKey: "", enabled: true, revision: stored.data.revision, info: { ...info, project: "Edited" } });
    assert.equal(modified.status, 200);
    assert.equal(modified.data.maskedKey, stored.data.maskedKey);
    assert.equal(await getEnabledOpenAiApiKey(), syntheticKey);
    const [after] = await connection.query("SELECT setting_value FROM system_settings WHERE setting_key LIKE 'api_openai_v1_secret_%' ORDER BY setting_key");
    assert.equal(after.map(row => row.setting_value).join(""), encrypted);
    assert.equal((await request("GET")).data.credentialError, null);
    console.log("PASS isolated actual certificate-verified TLS, OWNER-only same-origin API save, master absent denial, encrypted storage, mask and unchanged key on edit");
  } finally {
    globalThis.fetch = originalFetch;
    process.env.TDK_API_ENCRYPTION_KEY = master;
    process.env.TDK_TEST_HTTPS_ORIGIN = configuredOrigin.origin;
    await close(proxy);
    await close(app);
    await connection.end();
  }
}

try {
  assert.equal((await db.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  before = await snapshot();
  if (liveCredentialWrite) {
    const [rows] = await db.query(`SELECT COUNT(*) AS count FROM system_settings WHERE ${credentialScope}`);
    assert.equal(Number(rows[0].count), 0, "Existing OpenAI settings must not be changed by this browser test");
  }
  async function createFixture(owner) {
    const [person] = await db.execute("INSERT INTO staff(staff_code,name,role,is_active,admin_enabled,security_password_hash) VALUES (?,?,'MANAGER',1,1,'synthetic')", [`${tag}${owner ? "O" : "N"}`, tag]);
    const id = person.insertId;
    if (owner) { staffId = id; await db.execute("INSERT INTO admin_security_owners(staff_id) VALUES (?)", [id]); }
    else ordinaryId = id;
    const trust = randomBytes(32).toString("base64url"), session = `admin.${randomBytes(32).toString("base64url")}`;
    const [token] = await db.execute("INSERT INTO program_trust_tokens(program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)", [hash(trust), id]);
    if (owner) trustId = token.insertId; else ordinaryTrustId = token.insertId;
    const [row] = await db.execute("INSERT INTO staff_sessions(staff_id,trust_token_id,session_token_hash,session_type,status,owner_reauthenticated_at) VALUES (?,?,?,'ADMIN','ACTIVE',CURRENT_TIMESTAMP)", [id, token.insertId, hash(session)]);
    if (owner) sessionId = row.insertId; else ordinarySessionId = row.insertId;
    return `tdk_admin_session=${session}; tdk_adm_trust_${token.insertId}=${trust}`;
  }
  const cookie = await createFixture(true);
  const ordinaryCookie = await createFixture(false);
  const endpoint = new URL("/api/admin/security/openai", base);
  const get = path => call(new URL(path, base), { headers: { cookie } });
  const current = await get(endpoint.pathname);
  assert.equal(current.status, 200);
  assert.equal(current.data.masterKeyConfigured, liveHttps);
  assert.equal((await call(endpoint)).status, 401);
  assert.equal((await call(endpoint, { headers: { cookie: ordinaryCookie } })).status, 403);
  await db.execute("UPDATE staff_sessions SET owner_reauthenticated_at=DATE_SUB(NOW(),INTERVAL 48 HOUR) WHERE staff_session_id=?", [sessionId]);
  assert.equal((await get(endpoint.pathname)).status, 428);
  await db.execute("UPDATE staff_sessions SET owner_reauthenticated_at=CURRENT_TIMESTAMP WHERE staff_session_id=?", [sessionId]);
  const harmless = await call(endpoint, { method: "PUT", headers: { cookie, origin: base.origin }, body: {} });
  assert.equal(harmless.status, liveHttps ? 400 : 403);
  assert.match(harmless.data.message, liveHttps ? /API 설정을 확인/ : /안전한 동일 출처/);
  const settings = await get("/api/admin/ai/settings"), policy = await get("/api/admin/ai/assistant-policy");
  assert.equal(settings.status, 200); assert.equal(policy.status, 200);
  assert.equal(settings.data.paidModelTestEnabled, false);
  assert.equal(settings.data.orderAvailable, false);
  assert.equal(settings.data.translationAvailable, false);
  assert.equal(policy.data.enforcement, "NOT_ENFORCED");
  assert.equal((await get("/api/admin/ai/models")).status, 200);
  assert.equal((await get("/api/admin/ai/costs?view=usage")).status, 200);
  if (!liveCredentialWrite && !process.argv.includes("--browser-readiness-only")) await verifyIsolatedSave(cookie, ordinaryCookie);
  if (!liveHttps) {
    console.log("PASS existing HTTP TEST server: master missing, same-origin write denied, OWNER/reauth and paid blocking verified");
  } else {
    assert.equal((await call(endpoint, { method: "PUT", headers: { cookie, origin: "https://other.example" }, body: {} })).status, 403);
    const direct = await call(new URL(endpoint.pathname, `http://127.0.0.1:${process.env.PORT}`), { method: "PUT", headers: { cookie, origin: base.origin, host: base.host, "x-tdk-verified-https": "1" }, body: {} });
    assert.equal(direct.status, 403);
    console.log("PASS live certificate-verified TEST HTTPS, master loaded, same-origin write reached validation, other origin/direct HTTP denied");
    const { hashEmployeePin, hashSecurityPassword } = await import("../src/lib/auth.ts");
    await db.execute("UPDATE staff SET admin_login_id=?,employee_pin_hash=?,security_password_hash=? WHERE staff_id=? AND name=?",
      [loginId, await hashEmployeePin(pin), await hashSecurityPassword(password), staffId, tag]);
    const trustCookie = cookie.split("; ").find(value => value.startsWith("tdk_adm_trust_"));
    await withPromotionChrome({ base, cookie: trustCookie, viewport: { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false }, commandTimeoutMs: 30000 },
      async ({ navigate, evaluate, wait, button, click, send }) => {
        const card = '[...document.querySelectorAll("h2")].find(e=>e.textContent.trim()==="OpenAI API")?.closest("section")';
        const dialog = 'document.querySelector(\'[aria-labelledby="openai-edit-title"]\')';
        const login = await navigate("/tdkadm/login");
        assert.equal(login.errorText, undefined);
        await wait('location.pathname === "/tdkadm/login" && document.querySelector("h1")?.textContent === "TDKON"', "HTTPS ADM login page");
        assert.equal(await evaluate("location.protocol"), "https:");
        assert.equal(await evaluate("isSecureContext"), true);
        const session = await send("Runtime.evaluate", { expression: `fetch("/api/admin-center/login",{method:"POST",headers:{"Content-Type":"application/json"},body:${JSON.stringify(JSON.stringify({ loginId, pin }))}}).then(r=>r.status)`, awaitPromise: true, returnByValue: true });
        assert.equal(session.result.value, 200);
        const { cookies } = await send("Network.getCookies", { urls: [base.href] });
        const adminSession = cookies.find(item => item.name === "tdk_admin_session");
        assert.equal(adminSession?.secure, true);
        assert.equal(adminSession?.httpOnly, true);
        await navigate("/tdkadm/security/api");
        const passwordInput = 'document.querySelector("#owner-security-password")';
        await wait(`!!(${passwordInput}) && Object.keys(${passwordInput}).some(key=>key.startsWith("__reactProps$"))`, "hydrated OWNER reauthentication prompt");
        await evaluate(`(${passwordInput}).focus()`);
        await send("Input.insertText", { text: password });
        await wait(`!!(${button("인증")})`, "OWNER reauthentication button enabled");
        await click(button("인증"));
        await wait(`${card}?.innerText.includes("API 키 등록 상태")`, "HTTPS API management");
        assert.equal(await evaluate("location.protocol"), "https:");
        assert.equal(await evaluate("isSecureContext"), true);
        await click(button("수정", card));
        await wait(`${dialog}?.innerText.includes("새로운 API 키")`, "HTTPS edit dialog");
        assert.deepEqual(await evaluate(`[...(${dialog}).querySelectorAll("legend")].map(e=>e.innerText)`), ["계정 정보", "API 정보"]);
        assert.ok(await evaluate(`!/(서버에 TDK_API_ENCRYPTION_KEY|안전한 동일 출처 연결이 필요합니다|결제 정보|카드번호 마지막 4자리)/.test((${dialog}).innerText)`));
        assert.ok(await evaluate(`!(${button("저장", dialog)}).disabled`));
        // Missing fields fail request validation after HTTPS and OWNER verification, without a database write.
        const response = await send("Runtime.evaluate", { expression: `fetch("/api/admin/security/openai",{method:"PUT",headers:{"Content-Type":"application/json"},body:"{}"}).then(async r=>({status:r.status,message:(await r.json()).message}))`, awaitPromise: true, returnByValue: true });
        assert.equal(response.result.value.status, 400);
        assert.match(response.result.value.message, /API 설정을 확인/);
        if (liveCredentialWrite) {
          assert.equal(current.data.configured, false);
          const [existing] = await db.query(`SELECT COUNT(*) AS count FROM system_settings WHERE ${credentialScope}`);
          assert.equal(Number(existing[0].count), 0, "Credential settings must remain empty before the synthetic save");
          const { decryptOpenAiKey } = await import("../src/lib/openai-key-crypto.ts");
          const keyInput = `(${dialog}).querySelector('input[type=password]')`;
          async function saveSynthetic(suffix) {
            const synthetic = `sk-test-${randomBytes(24).toString("hex")}-${suffix}`;
            await wait(`!!(${keyInput}) && Object.keys(${keyInput}).some(key=>key.startsWith("__reactProps$"))`, "hydrated API key input");
            assert.equal(await evaluate(`(${dialog}).querySelector('input[type=checkbox]').checked`), false);
            await evaluate(`(${keyInput}).focus()`);
            await send("Input.insertText", { text: synthetic });
            await click(button("저장", dialog));
            await wait(`!(${dialog}) && (${card})?.innerText.includes("••••••••${suffix}") && (${card})?.innerText.includes("OpenAI 관리 정보를 저장했습니다.")`, "masked credential and save confirmation");
            const latest = await get(endpoint.pathname);
            assert.equal(latest.status, 200);
            assert.equal(latest.data.maskedKey, `••••••••${suffix}`);
            assert.equal(latest.data.enabled, false);
            assert.equal(latest.data.connection, null);
            assert.ok(!JSON.stringify(latest.data).includes(synthetic), "API response must not expose the credential");
            const [chunks] = await db.execute("SELECT setting_value FROM system_settings WHERE setting_key LIKE 'api#_openai#_v1#_secret#_%' ESCAPE '#' AND updated_by_staff_id=? ORDER BY setting_key", [staffId]);
            const ciphertext = chunks.map(row => row.setting_value).join("");
            assert.ok(ciphertext && ciphertext !== synthetic, "Expected encrypted credential rows");
            assert.ok(decryptOpenAiKey(ciphertext, Buffer.from(master, "hex")) === synthetic, "Stored ciphertext must decrypt to the synthetic key");
            return latest.data.revision;
          }
          liveFixtureStarted = true;
          const firstRevision = await saveSynthetic("v401");
          console.log("PASS live TEST ADM browser registered and verified an encrypted synthetic credential");
          await click(button("수정", card));
          await wait(`${dialog}?.innerText.includes("새로운 API 키")`, "second edit dialog");
          const secondRevision = await saveSynthetic("v402");
          assert.equal(secondRevision, firstRevision + 1);
          console.log("PASS live TEST ADM browser replaced the credential in the same server session");
        } else {
          await click(button("취소", dialog));
        }
        if (current.data.configured) assert.ok(await evaluate(`${card}?.innerText.includes(${JSON.stringify(current.data.maskedKey)})`));
        await navigate("/tdkadm/ai/models");
        await wait('document.body.innerText.includes("AI 모델 관리")', "HTTPS model management");
        await navigate("/tdkadm/ai/settings");
        await wait('document.body.innerText.includes("관리자 유료 모델 테스트가 승인되지 않았습니다.")', "HTTPS AI settings");
        assert.equal(await evaluate(`[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="저장된 모델 연결 테스트").disabled`), true);
        console.log("PASS actual trusted HTTPS ADM browser, OWNER PIN login, Secure session, password reauthentication, key input/save readiness, billing fields absent and paid test disabled");
      });
  }
} finally {
  let fixtureCleanupError;
  if (liveFixtureStarted && staffId) {
    try {
      await db.beginTransaction();
      const [rows] = await db.query(`SELECT updated_by_staff_id FROM system_settings WHERE ${credentialScope} FOR UPDATE`);
      if (rows.some(row => String(row.updated_by_staff_id) !== String(staffId))) throw Error("Another administrator changed the OpenAI settings. No credential rows were removed.");
      await db.execute(`DELETE FROM system_settings WHERE ${credentialScope} AND updated_by_staff_id=?`, [staffId]);
      await db.execute("DELETE FROM audit_logs WHERE staff_id=? AND entity_type='EXTERNAL_API' AND action_type IN ('API_REGISTER','API_CHANGE')", [staffId]);
      await db.commit();
    } catch (error) {
      await db.rollback();
      fixtureCleanupError = error;
    }
  }
  for (const [id, sid, tid] of [[staffId, sessionId, trustId], [ordinaryId, ordinarySessionId, ordinaryTrustId]]) {
    if (sid) await db.execute("DELETE FROM staff_sessions WHERE staff_session_id=? AND staff_id=?", [sid, id]);
    if (id === staffId && liveHttps && tid) {
      await db.execute("DELETE FROM staff_sessions WHERE staff_id=? AND trust_token_id=? AND session_type='ADMIN'", [id, tid]);
      await db.execute("DELETE FROM audit_logs WHERE staff_id=? AND action_type IN ('ADM_LOGIN_SUCCEEDED','ADM_LOGIN_FAILED','OWNER_SECURITY_AUTH_SUCCEEDED','OWNER_SECURITY_AUTH_FAILED')", [id]);
    }
    if (tid) await db.execute("DELETE FROM program_trust_tokens WHERE token_id=? AND enrolled_by_staff_id=?", [tid, id]);
    if (id) { await db.execute("DELETE FROM admin_security_owners WHERE staff_id=?", [id]); await db.execute("DELETE FROM staff WHERE staff_id=? AND name=?", [id, tag]); }
  }
  try {
    if (fixtureCleanupError) throw fixtureCleanupError;
    if (before) { assert.deepEqual(await snapshot(), before); console.log(`PASS ${protectedTables.length} protected TEST DB table hashes equal`); }
  } finally { await db.end(); }
}
