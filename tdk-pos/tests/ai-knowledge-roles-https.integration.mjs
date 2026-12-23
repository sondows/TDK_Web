import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import https from "node:https";
import { join } from "node:path";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL("https://192.168.0.54:3000");
const root = readFileSync(join(process.env.LOCALAPPDATA, "TDKON", "DevHttps", "root-ca.cer"));
const ca = "-----BEGIN CERTIFICATE-----\n" + root.toString("base64").match(/.{1,64}/g).join("\n") + "\n-----END CERTIFICATE-----\n";
const tag = "guideroles" + randomBytes(5).toString("hex");
const password = "S!" + randomBytes(16).toString("hex");
const pin = "741852";
const hash = value => {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$16384$8$1$${salt}$${scryptSync(value, salt, 64, { N:16384, r:8, p:1 }).toString("hex")}`;
};

function request(path, { cookie, body } = {}) {
  const payload = body === undefined ? null : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = https.request(new URL(path, base), {
      ca, method: payload === null ? "GET" : "POST",
      headers: { ...(cookie ? { cookie } : {}), ...(payload === null ? {} : {
        origin: base.origin, "content-type":"application/json", "content-length":Buffer.byteLength(payload),
      }) },
    }, response => {
      let data = "";
      response.setEncoding("utf8");
      response.on("data", chunk => { data += chunk; });
      response.on("end", () => {
        let json = {};
        try { json = JSON.parse(data); } catch { /* Status is checked by the caller. */ }
        resolve({ status: response.statusCode, cookies: response.headers["set-cookie"] ?? [], json });
      });
    });
    req.setTimeout(30000, () => req.destroy(new Error("TEST HTTPS request timed out")));
    req.on("error", reject);
    req.end(payload ?? undefined);
  });
}

const connection = await mysql.createConnection({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000,
});
const api = "/api/admin/ai/knowledge/board";
const screens = [
  { path:"/tdkadm/store-guide", title:"매장 안내정보", purpose:"STORE_INFO" },
  { path:"/tdkadm/store-guide/customer-role", title:"고객용 AI 역할", purpose:"CUSTOMER_ROLE" },
  { path:"/tdkadm/store-guide/staff-role", title:"직원용 AI 역할", purpose:"STAFF_ROLE" },
];
let staffId;
let appPool;
try {
  assert.equal((await connection.query("SELECT DATABASE() db"))[0][0].db, "TDK_POS_TEST");
  assert.equal((await request("/api/db-test")).json.result?.[0]?.database_name, "TDK_POS_TEST");
  assert.equal((await request(api)).status, 401);
  const [insert] = await connection.execute(
    "INSERT INTO staff (staff_code,name,role,admin_login_id,is_active,admin_enabled,employee_pin_hash,security_password_hash) VALUES (?,?,'MANAGER',?,1,1,?,?)",
    [tag,tag,tag,hash(pin),hash(password)]);
  staffId = Number(insert.insertId);
  const enrolled = await request("/api/admin-center/trust", { body:{ loginId:tag, password } });
  assert.equal(enrolled.status, 200, enrolled.json.code ?? enrolled.json.message);
  const trust = enrolled.cookies.find(value => /^tdk_adm_trust_\d+=/.test(value))?.split(";")[0];
  assert.ok(trust);
  const login = await request("/api/admin-center/login", { cookie:trust, body:{ loginId:tag, pin } });
  assert.equal(login.status, 200, login.json.code ?? login.json.message);
  const session = login.cookies.find(value => value.startsWith("tdk_admin_session="))?.split(";")[0];
  assert.ok(session);
  const cookie = `${trust}; ${session}`;
  const category = await request(api, { cookie, body:{ action:"category", value:{ name:tag, sortOrder:0 }, id:null, revision:null } });
  assert.equal(category.status, 200, category.json.message);

  const { loadAssistantRequestData } = await import("../src/lib/ai-public-request.ts");
  const { buildAssistantResponsesRequest } = await import("../src/lib/ai-public-request-model.ts");
  const { DEFAULT_ASSISTANT_POLICY } = await import("../src/lib/ai-assistant-policy-model.ts");
  const { requestAssistantResponses } = await import("../src/lib/openai-provider.ts");
  ({ pool:appPool } = await import("../src/db/index.ts"));
  const buildMock = async audience => buildAssistantResponsesRequest({
    ...await loadAssistantRequestData(audience), policy:DEFAULT_ASSISTANT_POLICY, language:"ko", question:"TEST",
  }, audience, "gpt-6-luna");
  async function sendMock(payload) {
    const originalFetch = globalThis.fetch;
    let sent;
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      sent = JSON.parse(options.body);
      return Response.json({ id:"resp_fixture", model:payload.model, status:"completed",
        output:[{ type:"message", content:[{ type:"output_text", text:"MOCK" }] }] });
    };
    try {
      const response = await requestAssistantResponses("fixture-only", payload, 1000);
      assert.equal(response.answer, "MOCK");
      assert.deepEqual(sent, payload);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  await withPromotionChrome({ base, cookie }, async ({ navigate, evaluate, wait, button, click }) => {
    const fill = (selector, value) => evaluate(`(() => {
      const field = document.querySelector(${JSON.stringify(selector)});
      if (!field) return false;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, ${JSON.stringify(value)});
      field.dispatchEvent(new Event("input", { bubbles:true }));
      field.dispatchEvent(new Event("change", { bubbles:true }));
      return true;
    })()`);
    const save = async () => {
      await click(button("저장"));
      await wait("document.querySelector('[role=status]')?.textContent === '저장했습니다.'", "saved item");
    };
    for (const { path, title, purpose } of screens) {
      const name = `${tag}-${purpose}`;
      await navigate(path);
      await wait(`document.querySelector('h1')?.textContent === ${JSON.stringify(title)}`, title);
      for (const screen of screens) {
        assert.ok(await evaluate(`!!document.querySelector('a[href="${screen.path}"]')`), screen.title);
      }
      if (purpose === "STORE_INFO") {
        await wait(`[...document.querySelectorAll('select[aria-label="분류 선택"] option')].some(o=>o.value===${JSON.stringify(tag)})`, "loaded store categories");
      } else {
        const count = purpose === "CUSTOMER_ROLE" ? 7 : 5;
        await wait(`document.querySelectorAll('tbody tr').length >= ${count}`, "migrated roles");
      }
      await click(button("신규 등록"));
      await wait("!!document.querySelector('form textarea')", "entry editor");
      if (purpose === "STORE_INFO") {
        await wait(`[...document.querySelectorAll('form select option')].some(o=>o.value===${JSON.stringify(tag)})`, "store category");
        assert.ok(await fill("form select", tag));
      }
      assert.ok(await fill("form input[maxlength='200']", name));
      assert.ok(await fill("form textarea", `${name} original`));
      await save();
      const off = await buildMock(purpose === "STAFF_ROLE" ? "STAFF" : "CUSTOMER");
      assert.ok(!JSON.stringify(off).includes(name));

      await click(button(name));
      assert.ok(await fill("form textarea", `${name} modified`));
      assert.ok(await fill("form input[type='number']", "-15"));
      await click("document.querySelector('form [role=switch]')");
      await save();
      const listed = await request(`${api}?purpose=${purpose}`, { cookie });
      assert.equal(listed.status, 200);
      const found = listed.json.entries.find(entry => entry.title === name);
      assert.ok(found?.enabled === 1 && found.sortOrder === -15 && found.content === `${name} modified`);
      const wrong = purpose === "STAFF_ROLE" ? "CUSTOMER_ROLE" : "STAFF_ROLE";
      assert.equal((await request(api, { cookie, body:{ action:"delete", purpose:wrong, id:found.entryId, revision:found.revision } })).status, 404);
      const customer = await buildMock("CUSTOMER");
      const worker = await buildMock("STAFF");
      if (purpose === "STORE_INFO") {
        assert.ok(JSON.parse(customer.input).publicKnowledgeData.some(entry => entry.title === name));
        assert.ok(JSON.parse(customer.input).publicMenuData.length > 0);
        assert.ok(!JSON.stringify(worker).includes(name));
      } else if (purpose === "CUSTOMER_ROLE") {
        assert.match(customer.instructions, new RegExp(name));
        assert.ok(customer.instructions.indexOf(name) < customer.instructions.indexOf("기본 역할"));
        assert.ok(!JSON.stringify(worker).includes(name));
      } else {
        assert.match(worker.instructions, new RegExp(name));
        assert.ok(!JSON.stringify(customer).includes(name));
        assert.equal(JSON.parse(worker.input).publicMenuData, undefined);
      }
      await sendMock(purpose === "STAFF_ROLE" ? worker : customer);
      await click(button(name));
      // Supply the user's affirmative answer to the browser dialog in this test tab.
      await evaluate("window.confirm = () => { window.deleteConfirmationSeen = true; return true; }");
      await click(button("삭제"));
      assert.ok(await evaluate("window.deleteConfirmationSeen"));
      await wait("document.querySelector('[role=status]')?.textContent === '삭제했습니다.'", "deleted item");
      assert.ok(!JSON.stringify(await buildMock(purpose === "STAFF_ROLE" ? "STAFF" : "CUSTOMER")).includes(name));
      console.log(`PASS ${purpose} actual HTTPS ADM, create, edit, OFF/ON, reorder, delete, request payload`);
    }
  });
} finally {
  if (appPool) await appPool.end();
  try {
    if (staffId) {
      await connection.execute("DELETE FROM ai_knowledge_entries WHERE created_by_staff_id=? AND title LIKE ?", [staffId,tag+"-%"]);
      await connection.execute("DELETE FROM ai_knowledge_categories WHERE name=?", [tag]);
      await connection.execute("DELETE FROM audit_logs WHERE staff_id=?", [staffId]);
      await connection.execute("DELETE FROM staff_sessions WHERE staff_id=?", [staffId]);
      await connection.execute("DELETE FROM program_trust_tokens WHERE enrolled_by_staff_id=?", [staffId]);
      await connection.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId,tag]);
    }
  } finally { await connection.end(); }
}
