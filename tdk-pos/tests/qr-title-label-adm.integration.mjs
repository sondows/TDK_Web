import assert from "node:assert/strict";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import sharp from "sharp";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
assert.equal(process.env.MENU_IMAGE_STORAGE_PATH, undefined, "Use the workspace test image store");
assert.equal(process.env.MENU_IMAGE_PUBLIC_BASE_URL, undefined);
const base = new URL(process.env.TDK_QR_TITLE_TEST_BASE_URL ?? "http://localhost:3000");
assert.ok(["localhost", "127.0.0.1"].includes(base.hostname) && base.protocol === "http:");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
const query = async (sql, args = []) => (await db.execute(sql, args))[0];
const first = async (sql, args = []) => (await query(sql, args))[0];
const insert = async (sql, args = []) => Number((await query(sql, args)).insertId);
const hash = value => createHash("sha256").update(value).digest("hex");
const tag = "ZZQRADM" + randomBytes(4).toString("hex");
const ids = { staff: 0, trust: 0, session: 0, menus: [] };
let cookie;

async function call(endpoint, { method = "GET", body, status = 200 } = {}) {
  const response = await fetch(new URL(endpoint, base), { method, body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body), headers: { cookie, origin: base.origin, ...(body instanceof FormData || body === undefined ? {} : { "content-type": "application/json" }) }, signal: AbortSignal.timeout(30000), cache: "no-store" });
  const data = await response.json().catch(() => null);
  assert.equal(response.status, status, `${method} ${endpoint}: ${JSON.stringify(data)}`);
  return data;
}

function editForm(menu, label, image) {
  const form = new FormData();
  form.set("name", menu.name);
  form.set("price", String(menu.price));
  form.set("categoryId", String(menu.categoryId));
  form.set("isActive", "true");
  form.set("isQrVisible", "true");
  form.set("removeImage", "false");
  form.set("components", "[]");
  form.set("optionConfig", JSON.stringify({ enabled: false, title: "", buttons: [], qrDescriptions: [], defaultIndex: 0 }));
  form.set("kdsKind", "NONE");
  form.set("kdsCompletionTimer", "false");
  form.set("kdsPostCookTimer", "false");
  form.set("kdsSimpleCook", "false");
  form.set("kdsVisible", "false");
  form.set("qrTitleLabel", JSON.stringify(label));
  if (image) form.set("image", new Blob([image], { type: "image/png" }), "fixture.png");
  return form;
}

try {
  assert.equal((await call("/api/db-test")).result[0].database_name.toUpperCase(), "TDK_POS_TEST");
  assert.equal((await first("SELECT DATABASE() AS name")).name.toUpperCase(), "TDK_POS_TEST");
  const category = await first("SELECT category_id AS id FROM menu_categories WHERE is_active=1 ORDER BY category_id LIMIT 1");
  assert.ok(category?.id);
  const salt = randomBytes(16).toString("hex");
  const pinHash = `scrypt$16384$8$1$${salt}$${scryptSync("019374", salt, 64).toString("hex")}`;
  ids.staff = await insert("INSERT INTO staff (staff_code,name,employee_pin_hash,role,is_active,pos_enabled,hos_enabled,admin_enabled) VALUES (?,?,?,'MANAGER',1,1,1,1)", [tag, tag, pinHash]);
  const trust = randomBytes(32).toString("base64url");
  const session = "admin." + randomBytes(32).toString("base64url");
  ids.trust = await insert("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)", [hash(trust), ids.staff]);
  ids.session = await insert("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?, ?, ?, 'ADMIN', 'ACTIVE')", [ids.staff, ids.trust, hash(session)]);
  cookie = `tdk_admin_session=${session}; tdk_adm_trust_${ids.trust}=${trust}`;

  const menu = { name: `${tag} one`, price: 10000, categoryId: category.id };
  const other = { name: `${tag} two`, price: 12000, categoryId: category.id };
  for (const item of [menu, other]) {
    const created = await call("/api/admin/menus", { method: "POST", status: 201, body: { ...item, isActive: true, isQrVisible: true, components: [], optionConfig: { enabled: false, title: "", buttons: [], qrDescriptions: [], defaultIndex: 0 }, kdsKind: "NONE", kdsCompletionTimer: false, kdsPostCookTimer: false, kdsSimpleCook: false, kdsVisible: false } });
    item.id = created.menu.menuId;
    ids.menus.push(item.id);
    assert.deepEqual((await call(`/api/admin/menus/${item.id}`)).qrTitleLabel, { enabled: false, text: "", color: "#D32F2F" });
  }
  const read = async item => (await call(`/api/admin/menus/${item.id}`)).qrTitleLabel;
  if (process.argv.includes("--browser")) {
    await withPromotionChrome({ base, cookie }, async ({ navigate, wait, evaluate, button, click, setViewport }) => {
      const dialog = 'document.querySelector(\'[role="dialog"]\')';
      const setting = `${dialog}?.querySelector('section[aria-label="QR 상단 홍보 문구 설정"]')`;
      const input = `${setting}?.querySelector('#qr-menu-title-label')`;
      const toggle = `${setting}?.querySelector('input[type="checkbox"]')`;
      const row = item => `[...document.querySelectorAll('[role="button"]')].find(e => e.textContent.includes(${JSON.stringify(item.name)}))`;
      const setText = async value => evaluate(`(() => { const el=${input}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
      const setInput = async (expression, value) => evaluate(`(() => { const el=${expression}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
      await navigate("/tdkadm/menus");
      await wait(`!!(${button("+ 새 메뉴 추가")}) && Object.keys(${button("+ 새 메뉴 추가")}).some(key => key.startsWith('__reactProps'))`, "ADM menu list and hydration");
      await click(button("+ 새 메뉴 추가"));
      await wait(`!!(${setting})`, "new menu label setting");
      assert.deepEqual(await evaluate(`({ enabled: ${toggle}.checked, disabled: ${input}.disabled, colors: ${setting}.querySelectorAll('[aria-label="QR 홍보 문구 글자 색상"] button').length })`), { enabled: false, disabled: true, colors: 7 });
      await click(toggle);
      await setText("   ");
      assert.equal(await evaluate(`${setting}.innerText.includes('실시간 미리보기') || ${setting}.querySelector('img') !== null`), false);
      assert.equal(await evaluate(`${setting}.querySelectorAll('button').length`), 7);
      await click(button("취소", dialog));
      await click(row(menu));
      await wait(`!!(${setting})`, "existing menu label setting");
      await click(toggle);
      await setText("지금이 흑돼지 적기!");
      await setViewport({ width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      for (const [name, color] of [["빨강", "#D32F2F"], ["주황", "#C26A16"], ["초록", "#237B45"], ["파랑", "#2563EB"], ["보라", "#9333EA"], ["회색", "#64748B"], ["검정", "#222222"]]) {
        await click(`${setting}.querySelector('button[aria-label="${name}"]')`);
        assert.equal(await evaluate(`${setting}.querySelector('button[aria-label="${name}"] > span').style.backgroundColor`), `rgb(${parseInt(color.slice(1, 3), 16)}, ${parseInt(color.slice(3, 5), 16)}, ${parseInt(color.slice(5, 7), 16)})`);
        assert.equal(await evaluate(`${setting}.querySelector('button[aria-label="${name}"]').getAttribute('aria-pressed')`), "true");
      }
      await click(toggle);
      assert.deepEqual(await evaluate(`({disabled:${input}.disabled, colorDisabled:[...${setting}.querySelectorAll('[aria-label="QR 홍보 문구 글자 색상"] button')].every(e=>e.disabled)})`), { disabled: true, colorDisabled: true });
      await click(toggle);
      assert.equal(await evaluate(`${input}.value`), "지금이 흑돼지 적기!");
      await setText("가".repeat(31));
      assert.equal(await evaluate(`${input}.value.length`), 30);
      await setText("인기메뉴");
      await click(`${setting}.querySelector('button[aria-label="보라"]')`);
      const priceField = `[...${dialog}.querySelectorAll('label')].find(e => e.textContent.includes('가격'))?.querySelector('input')`;
      await setInput(priceField, "");
      await click(button("저장", dialog));
      assert.equal(await evaluate(`!!${dialog} && ${input}.value === '인기메뉴'`), true);
      await setInput(priceField, "10000");
      await click(button("저장", dialog));
      await wait(`!${dialog}`, "ADM edit saved");
      assert.deepEqual(await read(menu), { enabled: true, text: "인기메뉴", color: "#9333EA" });
      await click(row(other));
      await wait(`!!(${setting})`, "second menu label setting");
      assert.equal(await evaluate(`${input}.value`), "");
      await click(button("취소", dialog));
      await click(row(menu));
      await wait(`!!(${setting})`, "first menu re-entry");
      assert.equal(await evaluate(`${input}.value`), "인기메뉴");
      await setText("저장하지 않은 문구");
      await click(button("취소", dialog));
      assert.deepEqual(await read(menu), { enabled: true, text: "인기메뉴", color: "#9333EA" });
    });
    console.log("PASS ADM Chrome: defaults, seven unlabeled color swatches on mobile, preview removal, 30-character limit, save, cancel, two-menu isolation");
  }
  const initial = { enabled: true, text: "지금이 흑돼지 적기!", color: "#2563EB" };
  await call(`/api/admin/menus/${menu.id}`, { method: "PATCH", body: editForm(menu, initial) });
  assert.deepEqual(await read(menu), initial);
  assert.deepEqual(await read(other), { enabled: false, text: "", color: "#D32F2F" });
  const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#237B45" } }).png().toBuffer();
  const changed = { enabled: true, text: "인기메뉴", color: "#9333EA" };
  const imageSaved = await call(`/api/admin/menus/${menu.id}`, { method: "PATCH", body: editForm(menu, changed, image) });
  assert.equal(imageSaved.menu.isQrVisible, 1);
  assert.ok(imageSaved.menu.imageUrl?.includes(`/api/menu-images/${menu.id}/`));
  assert.deepEqual(await read(menu), changed);
  const imageRows = await query("SELECT image_url AS url, image_type AS type FROM menu_images WHERE menu_id=? AND is_active=1", [menu.id]);
  assert.equal(imageRows.length, 3);
  const preserved = { enabled: false, text: changed.text, color: changed.color };
  const disabled = await call(`/api/admin/menus/${menu.id}`, { method: "PATCH", body: editForm(menu, preserved) });
  assert.equal(disabled.menu.imageUrl, imageSaved.menu.imageUrl);
  assert.deepEqual(await read(menu), preserved);
  assert.deepEqual(await query("SELECT image_url AS url, image_type AS type FROM menu_images WHERE menu_id=? AND is_active=1", [menu.id]), imageRows);
  assert.deepEqual(await read(other), { enabled: false, text: "", color: "#D32F2F" });
  // Closing the editor without calling PATCH leaves the persisted setting unchanged.
  assert.deepEqual(await read(menu), preserved);
  await call(`/api/admin/menus/${menu.id}`, { method: "PATCH", body: editForm(menu, { ...preserved, enabled: true }) });
  assert.deepEqual(await read(menu), changed);
  assert.equal((await first("SELECT price FROM menus WHERE menu_id=?", [menu.id])).price, "10000.00");
  console.log("PASS ADM QR label: new defaults, two-menu isolation, multipart label/image save, image and price preservation, disable/restore, GET re-read");
} finally {
  for (const id of ids.menus) {
    await query("DELETE FROM menu_images WHERE menu_id=?", [id]);
    await query("DELETE FROM menus WHERE menu_id=? AND pos_name LIKE ?", [id, tag + "%"]);
    const directory = path.resolve("public", "uploads", "menu", String(id));
    const root = path.resolve("public", "uploads", "menu");
    assert.equal(path.dirname(directory), root);
    await rm(directory, { recursive: true, force: true });
  }
  if (ids.session) await query("DELETE FROM staff_sessions WHERE staff_session_id=?", [ids.session]);
  if (ids.trust) await query("DELETE FROM program_trust_tokens WHERE token_id=?", [ids.trust]);
  if (ids.staff) await query("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [ids.staff, tag]);
  await db.end();
}
