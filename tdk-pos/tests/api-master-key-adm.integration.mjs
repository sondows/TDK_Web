import assert from "node:assert/strict";
import { createHash, randomBytes, X509Certificate } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, unlink } from "node:fs/promises";
import { createServer as httpServer, request as httpRequest } from "node:http";
import { createServer as httpsServer, request as httpsRequest } from "node:https";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import next from "next";
import ingress from "../kds-ingress.cjs";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

register("./qr-promotion-test-loader.mjs", import.meta.url);
const root = process.cwd();
const cfg = dotenv.parse(await readFile(".env.local"));
assert.equal(cfg.DB_NAME, "TDK_POS_TEST");
const host = "192.168.0.54";
const certDirectory = join(process.env.LOCALAPPDATA, "TDKON", "DevHttps");
const ca = new X509Certificate(await readFile(join(certDirectory, "root-ca.cer"))).toString();
const pfx = await readFile(join(certDirectory, "server.pfx"));
const passphrase = (await readFile(join(certDirectory, "pfx-password.txt"), "utf8")).trim();
const backupRoot = resolve(".codex-backups");
await mkdir(backupRoot, { recursive: true });
const directory = await mkdtemp(join(backupRoot, "api-key-adm-"));
const legacyRoot = await mkdtemp(join(tmpdir(), "tdkon-test-legacy-"));
const appDirectory = join(directory, "app");
const moduleLink = join(appDirectory, "node_modules");
const apiPath = "/api/admin/security/openai";
const hash = text => createHash("sha256").update(text).digest("hex");
const listen = (server, hostname) => new Promise((resolveListen, reject) => {
  server.once("error", reject);
  server.listen(0, hostname, () => resolveListen(server.address().port));
});
const close = server => new Promise(resolveClose => {
  if (!server?.listening) return resolveClose();
  server.close(resolveClose);
  server.closeAllConnections();
});
const secret = randomBytes(32).toString("hex");
const first = `sk-synthetic-${randomBytes(16).toString("hex")}-a123`;
const second = `sk-synthetic-${randomBytes(16).toString("hex")}-b456`;
const tables = ["system_settings", "audit_logs", "staff", "staff_sessions", "program_trust_tokens", "admin_security_owners", "admin_auth_attempts", "ai_model_discoveries", "ai_model_discovery_snapshots"];
const externalFetch = globalThis.fetch;
let db, app, plain, secure, origin, linked = false, rejectAudit = false, modelProbes = 0;

function request(url, { method = "GET", cookie, from, body } = {}) {
  return new Promise((resolveRequest, reject) => {
    const tls = url.protocol === "https:";
    const req = (tls ? httpsRequest : httpRequest)(url, {
      method, ...(tls && { ca }), headers: { ...(cookie && { cookie }), ...(from && { origin: from }), ...(body && { "content-type": "application/json" }) },
    }, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => {
        try { resolveRequest({ status: res.statusCode, data: JSON.parse(Buffer.concat(chunks)) }); }
        catch { reject(Error(`Unexpected test HTTP status ${res.statusCode}`)); }
      });
    });
    req.on("error", reject);
    req.setTimeout(30000, () => req.destroy(Error("TEST request timed out")));
    req.end(body && JSON.stringify(body));
  });
}

try {
  db = await mysql.createConnection({ host: cfg.DB_HOST, port: Number(cfg.DB_PORT ?? 3306), user: cfg.DB_USER, password: cfg.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
  assert.equal((await db.query("SELECT DATABASE() AS dbName"))[0][0].dbName, "TDK_POS_TEST");
  const { apiCredentialSettingKeys, loadApiMasterKey } = await import("../src/lib/api-master-key.ts");
  const placeholders = apiCredentialSettingKeys.map(() => "?").join(",");
  const protectedSettings = async connection => (await connection.execute(`SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN (${placeholders}) ORDER BY setting_key`, apiCredentialSettingKeys))[0];
  const protectedHash = hash(JSON.stringify(await protectedSettings(db)));
  // Check the old TEST configuration in a disposable store without writing to TEST settings.
  const oldFile = (await readFile(join(root, ".env.test-ai.local"), "utf8"));
  const oldEnv = dotenv.parse(oldFile);
  assert.ok(/^[a-f0-9]{64}$/i.test(oldEnv.TDK_API_ENCRYPTION_KEY ?? ""));
  const reused = await loadApiMasterKey({ NODE_ENV: "development", DB_NAME: "TDK_POS_TEST", TDK_API_SECRET_DIRECTORY: legacyRoot },
    async () => new Map((await protectedSettings(db)).map(row => [row.setting_key, row.setting_value])), root);
  assert.ok(reused.equals(Buffer.from(oldEnv.TDK_API_ENCRYPTION_KEY, "hex")));
  console.log("PASS existing TEST master key reused in isolated storage");

  for (const table of tables) {
    await db.query(`CREATE TEMPORARY TABLE \`isolated_${table}\` LIKE \`${table}\``);
    await db.query(`ALTER TABLE \`isolated_${table}\` RENAME TO \`${table}\``);
  }
  const guard = method => (statement, args) => {
    const sql = typeof statement === "string" ? statement : statement.sql;
    const write = /^\s*(?:insert into|update|delete from)\s+`?([a-z_]+)/i.exec(sql)?.[1];
    if (write && !tables.includes(write)) throw Error("Only test temporary tables may be written");
    if (write === "audit_logs" && rejectAudit) throw Error("Synthetic audit insert failure");
    return db[method](statement, args);
  };
  const connection = { query: guard("query"), execute: guard("execute"), beginTransaction: db.beginTransaction.bind(db), commit: db.commit.bind(db), rollback: db.rollback.bind(db), release() {} };
  globalThis.__tdkonMysqlPool = { query: connection.query, execute: connection.execute, getConnection: async () => connection };
  globalThis.__tdkonQrCartRetentionStarted = true;
  globalThis.__tdkonKasiHolidaySyncStarted = true;

  const { hashEmployeePin, hashSecurityPassword } = await import("../src/lib/auth.ts");
  const password = `Synthetic!${randomBytes(16).toString("hex")}`, pin = "739105", loginId = "testapiowner";
  const [owner] = await db.execute("INSERT INTO staff(staff_code,name,role,is_active,admin_enabled,admin_login_id,employee_pin_hash,security_password_hash) VALUES ('TESTOWNER','Synthetic OWNER','MANAGER',1,1,?,?,?)", [loginId, await hashEmployeePin(pin), await hashSecurityPassword(password)]);
  await db.execute("INSERT INTO admin_security_owners(staff_id) VALUES (?)", [owner.insertId]);
  const [ordinary] = await db.execute("INSERT INTO staff(staff_code,name,role,is_active,admin_enabled) VALUES ('TESTADMIN','Synthetic Admin','MANAGER',1,1)");
  async function session(staffId) {
    const trust = randomBytes(32).toString("base64url"), token = `admin.${randomBytes(32).toString("base64url")}`;
    const [device] = await db.execute("INSERT INTO program_trust_tokens(program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)", [hash(trust), staffId]);
    await db.execute("INSERT INTO staff_sessions(staff_id,trust_token_id,session_token_hash,session_type,status,owner_reauthenticated_at) VALUES (?,?,?,'ADMIN','ACTIVE',CURRENT_TIMESTAMP)", [staffId, device.insertId, hash(token)]);
    return { trust: `tdk_adm_trust_${device.insertId}=${trust}`, cookie: `tdk_admin_session=${token}; tdk_adm_trust_${device.insertId}=${trust}` };
  }
  const auth = await session(owner.insertId);
  const ordinaryAuth = await session(ordinary.insertId);

  await mkdir(join(appDirectory, ".codex-backups"), { recursive: true });
  for (const file of ["src", "package.json", "kds-ingress.cjs", "next.config.ts", "tsconfig.json", "postcss.config.mjs"]) {
    await cp(join(root, file), join(appDirectory, file), { recursive: true });
  }
  await symlink(join(root, "node_modules"), moduleLink, "junction");
  linked = true;
  Object.assign(process.env, cfg, { NODE_ENV: "development", DB_NAME: "TDK_POS_TEST", TDK_API_SECRET_SCOPE: "TEST", TDK_API_SECRET_DIRECTORY: join(directory, "managed"),
    TDK_APP_BIND_HOST: "127.0.0.1", TDK_TEST_HTTPS_PROXY_SECRET: secret, SESSION_COOKIE_SECURE: "true", AI_ASSISTANT_PAID_TEST_ENABLED: "false" });
  delete process.env.TDK_API_ENCRYPTION_KEY;
  process.chdir(appDirectory);

  secure = httpsServer({ pfx, passphrase, minVersion: "TLSv1.2" }, (req, res) => {
    const headers = ingress.prepareTestHttpsProxyHeaders(req, origin, secret);
    if (!headers) { res.writeHead(421).end(); return; }
    const upstream = httpRequest({ hostname: "127.0.0.1", port: plain.address().port, path: req.url, method: req.method, headers }, reply => {
      res.writeHead(reply.statusCode, reply.headers); reply.pipe(res);
    });
    upstream.on("error", () => res.writeHead(502).end());
    req.pipe(upstream);
  });
  origin = new URL(`https://${host}:${await listen(secure, host)}`);
  process.env.TDK_TEST_HTTPS_ORIGIN = origin.origin;
  plain = httpServer((req, res) => {
    ingress.prepareKdsIngressHeaders(req, { publicHost: "tdkon.myasustor.com", appBindHost: "127.0.0.1" });
    void app.getRequestHandler()(req, res);
  });
  const appPort = await listen(plain, "127.0.0.1");
  globalThis.fetch = (resource, options) => {
    const url = new URL(resource instanceof Request ? resource.url : resource);
    if (url.origin !== "https://api.openai.com") return externalFetch(resource, options);
    assert.equal(url.pathname, "/v1/models", "Only a mocked models-list request is allowed");
    const expected = modelProbes++ === 0 ? first : second;
    assert.ok(new Headers(options?.headers).get("authorization") === `Bearer ${expected}`, "Model probe must use current credential");
    return Promise.resolve(Response.json({ data: [{ id: "gpt-6-synthetic" }] }));
  };
  app = next({ dev: true, dir: appDirectory, hostname: "localhost", port: appPort, webpack: true });
  await app.prepare();
  const keyPath = join(directory, "managed", "TDK_POS_TEST", "master-key.json");
  const keyFile = await readFile(keyPath);
  const key = Buffer.from(JSON.parse(keyFile).key, "hex");
  const { decryptOpenAiKey } = await import("../src/lib/openai-key-crypto.ts");
  const call = (method = "GET", args = {}) => request(new URL(apiPath, origin), { method, cookie: auth.cookie, from: origin.origin, ...args });
  assert.equal((await call()).data.credentialError, null);
  const info = { loginMethod: "Google", loginId: "synthetic@example.invalid", organization: "Synthetic", project: "Synthetic", keyName: "Test key" };
  const body = { revision: 0, enabled: true, apiKey: first, info };
  assert.equal((await call("PUT", { cookie: null, body })).status, 401);
  assert.equal((await call("PUT", { cookie: ordinaryAuth.cookie, body })).status, 403);
  assert.equal((await call("PUT", { from: "https://other.example", body })).status, 403);
  assert.equal((await request(new URL(apiPath, `http://127.0.0.1:${appPort}`), { method: "PUT", cookie: auth.cookie, from: origin.origin, body })).status, 403);
  console.log("PASS actual TEST Next startup generated the key; cross-origin, HTTP and unauthorized saves blocked");

  const saveState = async () => (await call()).data;
  const probe = () => request(new URL(`${apiPath}/test`, origin), { method: "POST", from: origin.origin, cookie: auth.cookie });
  async function assertEncrypted(expected) {
    const rows = await protectedSettings(db);
    const value = rows.filter(row => row.setting_key.startsWith("api_openai_v1_secret_")).map(row => row.setting_value).join("");
    assert.ok(!JSON.stringify(rows).includes(expected));
    assert.ok(decryptOpenAiKey(value, key) === expected);
    return value;
  }
  await withPromotionChrome({ base: origin, cookie: auth.trust, viewport: { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false }, commandTimeoutMs: 45000 },
    async ({ navigate, evaluate, wait, button, click, send, setViewport }) => {
      const card = '[...document.querySelectorAll("h2")].find(e=>e.textContent.trim()==="OpenAI API")?.closest("section")';
      const dialog = 'document.querySelector(\'[aria-labelledby="openai-edit-title"]\')';
      const setInput = (selector, value) => evaluate(`(() => { const input = ${selector}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,${JSON.stringify(value)}); input.dispatchEvent(new Event("input",{bubbles:true})); })()`);
      const openEdit = async () => { await click(button("수정", card)); await wait(`!!(${dialog})`, "OpenAI dialog"); };
      const save = async suffix => {
        await click(button("저장", dialog));
        await wait(`${card}?.innerText.includes("••••••••${suffix}") && ${card}?.innerText.includes("OpenAI 관리 정보를 저장했습니다.")`, "saved masked credential");
      };
      const login = await navigate("/tdkadm/login");
      assert.equal(login.errorText, undefined);
      await wait('location.pathname === "/tdkadm/login" && isSecureContext && document.querySelector("h1")?.textContent === "TDKON"', "trusted TEST login");
      const result = await send("Runtime.evaluate", { expression: `fetch("/api/admin-center/login",{method:"POST",headers:{"Content-Type":"application/json"},body:${JSON.stringify(JSON.stringify({ loginId, pin }))}}).then(r=>r.status)`, returnByValue: true, awaitPromise: true });
      assert.equal(result.result.value, 200);
      const { cookies } = await send("Network.getCookies", { urls: [origin.href] });
      assert.ok(cookies.some(cookie => cookie.name === "tdk_admin_session" && cookie.secure && cookie.httpOnly));
      await navigate("/tdkadm/security/api");
      await wait('!!document.querySelector("#owner-security-password")', "OWNER reauthentication prompt");
      await setInput('document.querySelector("#owner-security-password")', password);
      await wait(`!!(${button("인증")})`, "reauthentication submit");
      await click(button("인증"));
      await wait(`!!(${button("수정", card)})`, "authorized OpenAI management");
      await openEdit();
      assert.ok(await evaluate(`!/(TDK_API_ENCRYPTION_KEY|API 보안 저장소|결제 메모|카드번호 마지막 4자리)/.test((${dialog}).innerText)`));
      await setInput(`(${dialog}).querySelector('input[type=password]')`, first);
      await setInput(`[...(${dialog}).querySelectorAll('label')].find(l=>l.textContent.includes('API 키 이름')).querySelector('input')`, "Synthetic browser key");
      await click(`(${dialog}).querySelector('input[type=checkbox]')`);
      await save("a123");
      const state = await saveState();
      assert.equal(state.enabled, true);
      assert.equal(state.info.keyName, "Synthetic browser key");
      assert.ok(!JSON.stringify(state).includes(first));
      const original = await assertEncrypted(first);
      assert.equal((await probe()).data.status, "OK");
      assert.equal((await saveState()).connection.status, "OK");

      rejectAudit = true;
      try { assert.equal((await call("PUT", { body: { ...body, revision: state.revision, apiKey: second } })).status, 503); }
      finally { rejectAudit = false; }
      assert.ok(await assertEncrypted(first) === original, "Audit failure must roll back the replacement");
      await setViewport({ width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await openEdit();
      await setInput(`(${dialog}).querySelector('input[type=password]')`, second);
      await save("b456");
      assert.equal((await saveState()).connection, null);
      const current = await assertEncrypted(second);
      await openEdit();
      await save("b456");
      assert.ok(await assertEncrypted(second) === current);
      await navigate("/tdkadm/security/api");
      await wait(`${card}?.innerText.includes("••••••••b456")`, "reload shows saved masked key on mobile");
      assert.ok(await evaluate(`!document.body.innerText.includes(${JSON.stringify(second)})`));
      await db.execute("DELETE FROM system_settings WHERE setting_key='api_openai_v1_probe_attempt'");
      assert.equal((await probe()).data.status, "OK");
      assert.equal(modelProbes, 2);
      const settings = (await request(new URL("/api/admin/ai/settings", origin), { cookie: auth.cookie })).data;
      const policy = (await request(new URL("/api/admin/ai/assistant-policy", origin), { cookie: auth.cookie })).data;
      assert.equal(settings.paidModelTestEnabled, false);
      assert.equal(policy.enforcement, "NOT_ENFORCED");
    });
  assert.ok(keyFile.equals(await readFile(keyPath)));
  for (const table of tables) await db.query(`DROP TEMPORARY TABLE \`${table}\``);
  assert.equal(hash(JSON.stringify(await protectedSettings(db))), protectedHash);
  console.log("PASS authenticated PC/mobile TEST ADM saves, rollback, keyless edit, generation reset, mocked model probe and paid-test blocking; original credential rows preserved");
} finally {
  globalThis.fetch = externalFetch;
  await close(secure);
  await close(plain);
  await app?.close();
  await db?.end();
  process.chdir(root);
  assert.equal(dirname(directory), backupRoot);
  if (linked) {
    assert.equal(await realpath(moduleLink), await realpath(join(root, "node_modules")));
    await unlink(moduleLink);
  }
  await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  assert.equal(dirname(legacyRoot), resolve(tmpdir()));
  await rm(legacyRoot, { recursive: true, force: true });
}
