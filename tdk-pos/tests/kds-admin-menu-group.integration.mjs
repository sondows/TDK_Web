import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL(process.env.TDK_KDS_TEST_URL ?? "http://localhost:3000");
assert.ok(["localhost", "127.0.0.1"].includes(base.hostname) && base.protocol === "http:" && base.href === base.origin + "/");
const readiness = await fetch(new URL("/api/db-test", base)).then(response => response.json());
assert.equal(readiness.result[0].database_name.toUpperCase(), "TDK_POS_TEST");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
const query = async (sql, args = []) => (await db.execute(sql, args))[0];
const hash = value => createHash("sha256").update(value).digest("hex");
const tag = "ZZKDSADM" + randomBytes(5).toString("hex");
const existingName = `${tag}-existing`;
const newName = `${tag}-new`;
let staffId, trustId, sessionId, existingId, createdId;
try {
  const category = (await query("SELECT category_id FROM menu_categories WHERE is_active=1 ORDER BY sort_order,category_id LIMIT 1"))[0];
  assert.ok(category);
  staffId = Number((await query("INSERT INTO staff (staff_code,name,role,is_active,admin_enabled) VALUES (?,?,'MANAGER',1,1)", [tag, tag])).insertId);
  const trust = randomBytes(32).toString("base64url");
  const session = `admin.${randomBytes(32).toString("base64url")}`;
  trustId = Number((await query("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)", [hash(trust), staffId])).insertId);
  sessionId = Number((await query("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'ADMIN','ACTIVE')", [staffId, trustId, hash(session)])).insertId);
  existingId = Number((await query(`INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,kds_visible,kds_kind,kds_group_key,kds_simple_cook)
    VALUES (?,?,?,1000,1,1,'ADDON','legacy-key',1)`, [tag, existingName, category.category_id])).insertId);
  const cookie = `tdk_admin_session=${session}; tdk_adm_trust_${trustId}=${trust}`;
  await withPromotionChrome({ base, cookie }, async ({ navigate, wait, evaluate, button, click }) => {
    const dialog = 'document.querySelector(\'[role="dialog"]\')';
    const field = label => `[...${dialog}.querySelectorAll("label")].find(e => e.textContent.includes(${JSON.stringify(label)}))?.querySelector("input,select")`;
    const set = async (expression, value) => evaluate(`(() => { const element = ${expression}; const proto = element.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto,"value").set.call(element,${JSON.stringify(value)}); element.dispatchEvent(new Event(element.tagName === "SELECT" ? "change" : "input",{bubbles:true})); })()`);
    await navigate("/tdkadm/menus");
    await wait(`!!(${button("+ 새 메뉴 추가")})`, "ADM menu list");
    await wait(`Object.keys(${button("+ 새 메뉴 추가")}).some(key => key.startsWith("__reactProps"))`, "ADM menu hydration");
    await click(button("+ 새 메뉴 추가"));
    await wait(`!!${dialog} && !!(${field("조리분류")})`, "new menu dialog");
    assert.equal(await evaluate(`${dialog}.innerText.includes("동시 조리 그룹")`), false);
    await set(field("메뉴명"), newName);
    await set(field("가격"), "1000");
    await set(field("조리분류"), "ADDON");
    await click(field("단순조리"));
    await click(button("메뉴 추가", dialog));
    await wait(`!${dialog} && document.body.innerText.includes(${JSON.stringify(newName)})`, "new menu saved");
    createdId = Number((await query("SELECT menu_id FROM menus WHERE pos_name=?", [newName]))[0].menu_id);
    const row = `[...document.querySelectorAll('[role="button"]')].find(e => e.textContent.includes(${JSON.stringify(existingName)}))`;
    await click(row);
    await wait(`!!${dialog} && !!(${field("조리분류")})`, "edit menu dialog");
    assert.equal(await evaluate(`${dialog}.innerText.includes("동시 조리 그룹")`), false);
    await set(field("조리분류"), "NONE");
    await click(button("저장", dialog));
    await wait(`!${dialog}`, "existing menu saved");
    const saved = (await query("SELECT kds_group_key,kds_kind FROM menus WHERE menu_id=?", [existingId]))[0];
    assert.equal(saved.kds_group_key, "legacy-key");
    assert.equal(saved.kds_kind, "NONE");
    const created = (await query("SELECT kds_group_key,kds_kind,kds_simple_cook FROM menus WHERE menu_id=?", [createdId]))[0];
    assert.equal(created.kds_group_key, null);
    assert.equal(created.kds_kind, "ADDON");
    assert.equal(created.kds_simple_cook, 1);
  });
  console.log("PASS ADM Chrome: create/edit fields, simple-cook save and legacy group preservation");
} finally {
  if (!createdId) createdId = Number((await query("SELECT menu_id FROM menus WHERE pos_name=?", [newName]))[0]?.menu_id ?? 0);
  if (createdId) await query("DELETE FROM menus WHERE menu_id=? AND pos_name=?", [createdId, newName]);
  if (existingId) await query("DELETE FROM menus WHERE menu_id=? AND menu_code=?", [existingId, tag]);
  if (sessionId) await query("DELETE FROM staff_sessions WHERE staff_session_id=?", [sessionId]);
  if (trustId) await query("DELETE FROM program_trust_tokens WHERE token_id=?", [trustId]);
  if (staffId) await query("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
  await db.end();
}
