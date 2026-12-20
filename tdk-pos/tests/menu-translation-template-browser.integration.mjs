import assert from "node:assert/strict";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL("http://localhost:3000");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const tag = `MTF_${randomBytes(6).toString("hex")}`;
const menuName = `테스트 메뉴 ${tag}`, categoryName = `테스트 분류 ${tag}`;
const password = `S!${randomBytes(12).toString("hex")}`, pin = "741852";
const loginId = tag.toLowerCase().replace("_", "");
const makeHash = value => { const salt = randomBytes(16).toString("hex"); return `scrypt$16384$8$1$${salt}$${scryptSync(value, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex")}`; };
const locales = ["en", "ja", "zh-CN", "zh-TW"];
const labels = ["영어", "일어", "중국어간체", "중국어번체"];
const template = labels.join("\n\n");
const templateError = "기본 입력 양식을 실제 번역문으로 변경해 주세요.";
let staffId, categoryId, menuId, cookie, baseline;
const protectedTables = ["menu_categories", "menus", "qr_menu_descriptions", "menu_localization_sources", "menu_localization_entries", "menu_translations"];
const snapshot = async () => {
  const result = {};
  for (const table of protectedTables) {
    const [rows] = await db.query(`SELECT * FROM \`${table}\``);
    result[table] = createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex");
  }
  return result;
};
const call = async (path, { method = "GET", body, auth = cookie } = {}) => {
  const response = await fetch(new URL(path, base), { method, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(30000), headers: { origin: base.origin, ...(auth ? { cookie: auth } : {}), ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  return { response, data };
};
const expect = (result, status, label) => assert.equal(result.response.status, status, `${label}: ${result.response.status} ${result.data.message ?? ""}`);
const fields = [
  { kind: "MENU", field: "name", tab: "메뉴명", title: "제목불러오기", values: ["Test menu", "テストメニュー", "测试菜单", "測試菜單"] },
  { kind: "MENU", field: "short", tab: "간단설명", title: "간단설명불러오기", values: ["Short first\nShort second", "短い説明\n次の行", "简短说明\n第二行", "簡短說明\n第二行"] },
  { kind: "MENU", field: "detail", tab: "상세설명", title: "상세설명불러오기", values: ["First detail\n  Indented line", "詳しい説明\n次の行", "详细说明\n第二行", "詳細說明\n第二行"] },
  { kind: "MENU", field: "origin", tab: "원산지", title: "원산지불러오기", values: ["Pork: Korea\nRice: Korea", "豚肉: 韓国\n米: 韓国", "猪肉: 韩国\n大米: 韩国", "豬肉: 韓國\n米: 韓國"] },
  { kind: "CATEGORY", field: "name", title: "외국어 불러오기", values: ["Test\ncategory", "テスト分類", "测试分类", "測試分類"] },
];
const target = field => ({ kind: field.kind, id: field.kind === "MENU" ? menuId : categoryId, field: field.field });
const detail = async field => {
  const query = new URLSearchParams({ section: "menu", ...target(field) });
  const result = await call(`/api/admin/localization?${query}`); expect(result, 200, "localization detail");
  return result.data;
};
const savedValues = async field => (await detail(field)).translations.map(row => row.translatedText ?? "");

try {
  const [[identity]] = await db.query("SELECT DATABASE() name"); assert.equal(identity.name, "TDK_POS_TEST");
  const probe = await call("/api/db-test"); assert.equal(probe.data.result?.[0]?.database_name, "TDK_POS_TEST");
  baseline = await snapshot();
  let [insert] = await db.execute("INSERT INTO staff (staff_code,name,role,admin_login_id,is_active,admin_enabled,employee_pin_hash,security_password_hash) VALUES (?,?,'MANAGER',?,1,1,?,?)", [tag, tag, loginId, makeHash(pin), makeHash(password)]);
  staffId = Number(insert.insertId);
  const trust = await call("/api/admin-center/trust", { method: "POST", body: { loginId, password } }); expect(trust, 200, "normal trust enrollment");
  const trustCookie = trust.response.headers.get("set-cookie")?.split(";")[0]; assert.ok(/^tdk_adm_trust_\d+=/.test(trustCookie ?? ""));
  const login = await call("/api/admin-center/login", { method: "POST", body: { loginId, pin }, auth: trustCookie }); expect(login, 200, "normal PIN login");
  const sessionCookie = login.response.headers.get("set-cookie")?.split(";")[0]; assert.ok(/^tdk_admin_session=/.test(sessionCookie ?? ""));
  cookie = `${trustCookie}; ${sessionCookie}`;
  [insert] = await db.execute("INSERT INTO menu_categories (pos_name,sort_order,is_active) VALUES (?,9999,0)", [categoryName]); categoryId = Number(insert.insertId);
  [insert] = await db.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,1000,0,0)", [tag, menuName, categoryId]); menuId = Number(insert.insertId);
  await db.execute("INSERT INTO qr_menu_descriptions (menu_id,locale_code,short_description,detail_description,origin_description) VALUES (?,'ko',?,?,?)", [menuId, "검증용 간단설명", "검증용 상세설명\n두 번째 줄", "돼지고기: 국내산\n쌀: 국내산"]);
  for (const field of fields) {
    const before = await detail(field);
    for (const [index, locale] of locales.entries()) {
      const row = before.translations[index]; assert.ok(row.sourceHash, "fixture Korean source available");
      const write = await call("/api/admin/localization", { method: "POST", body: { action: "translation", target: target(field), locale, text: `Original ${field.kind} ${field.field} ${locale}`, sourceHash: row.sourceHash, revision: row.revision ?? 0, expectedText: row.translatedText ?? null } });
      expect(write, 200, "fixture existing translation through actual API");
    }
    field.original = await savedValues(field);
    assert.equal(field.original.length, 4);
  }
  console.log("PASS TEST identity, actual ADM login and temporary Korean sources plus existing four translations");

  await withPromotionChrome({ base, cookie, viewport: { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, commandTimeoutMs: 55000 }, async ({ navigate, wait, evaluate, send, screenshot }) => {
    const openDialog = `([...document.querySelectorAll('dialog[open]')].find(d=>d.querySelector('textarea[aria-label="번역문 붙여넣기"]')))`;
    const dialog = `([...document.querySelectorAll('dialog[open]')].find(d=>d.querySelector('form')?.querySelector('button[type="submit"]')))`;
    const input = `(${openDialog})?.querySelector('textarea[aria-label="번역문 붙여넣기"]')`;
    const visibleButton = text => `([...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled&&b.getClientRects().length>0))`;
    const popButton = text => `([...(${dialog}).querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}))`;
    const ctrlAInsert = async text => {
      await wait(`document.activeElement===(${input})`, "textarea keyboard focus");
      await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA", windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65, modifiers: 2 });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 2 });
      assert.ok(await evaluate(`(${input}).selectionStart===0 && (${input}).selectionEnd===(${input}).value.length`), "Ctrl+A selects real textarea content");
      if (text) await send("Input.insertText", { text });
      else {
        await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
        await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
      }
      await wait(`(${input})?.value===${JSON.stringify(text)}`, "multiline text inserted into controlled textarea");
    };
    const openImport = async field => {
      await wait(`!!${visibleButton(field.title)}`, `enabled ${field.title}`);
      await evaluate(`${visibleButton(field.title)}.click()`);
      await wait(`(${input})?.value===${JSON.stringify(template)} && document.activeElement===(${input})`, `${field.title} real input and focus`);
      assert.equal(await evaluate(`(${input}).value.length`), template.length);
    };
    const cancelImport = async () => { await evaluate(`${popButton("취소")}.click()`); await wait(`!${dialog}`, "import closed"); };
    const assertError = async message => { await evaluate(`${popButton("적용")}.click()`); await wait(`(${dialog})?.querySelector('[role="alert"]')?.textContent===${JSON.stringify(message)}`, "expected validation error"); };
    const valuesInEditor = field => {
      const scope = `${visibleButton(field.title)}.parentElement`;
      return field.field === "origin"
        ? `[...(${scope}).querySelectorAll('[aria-label="원산지 정보 입력"]')].map(e=>e.textContent)`
        : `[...(${scope}).querySelectorAll('input[aria-label$=" 번역"], textarea[aria-label$=" 번역"]')].map(e=>e.value)`;
    };
    const capture = async path => {
      await evaluate(`document.querySelectorAll('nextjs-portal').forEach(e=>e.style.visibility='hidden')`);
      try { await screenshot(path); }
      finally { await evaluate(`document.querySelectorAll('nextjs-portal').forEach(e=>e.style.removeProperty('visibility'))`); }
    };
    const selectMenu = async () => {
      await navigate("/tdkadm/information/menu");
      const row = `([...document.querySelectorAll('aside[aria-label="메뉴 목록"] button')].find(b=>b.firstElementChild?.textContent===${JSON.stringify(menuName)}))`;
      await wait(`!!${row} && Object.keys(${row}).some(k=>k.startsWith('__reactProps'))`, "hydrated TEST menu list");
      await evaluate(`${row}.click()`);
      await wait(`document.querySelector('[aria-label="메뉴 설명 편집"] h2')?.textContent===${JSON.stringify(menuName)} && !!${visibleButton("제목불러오기")}`, "selected temporary menu and imported translation loaded");
    };
    const selectCategory = async () => {
      await navigate("/tdkadm/menus/categories");
      const row = `([...document.querySelectorAll('article')].find(a=>[...a.querySelectorAll('input')].some(i=>i.value===${JSON.stringify(categoryName)})))`;
      const action = `([...(${row})?.querySelectorAll('button')??[]].find(b=>b.textContent.trim()==='외국어 등록'))`;
      await wait(`!!${action} && Object.keys(${action}).some(k=>k.startsWith('__reactProps'))`, "hydrated temporary category row");
      await evaluate(`${action}.click()`);
      await wait(`!!${visibleButton("외국어 불러오기")}`, "category translation editor loaded");
    };

    await selectMenu();
    for (const field of fields) {
      if (field.kind === "CATEGORY") await selectCategory();
      else {
        const tab = `([...document.querySelectorAll('[role="tablist"][aria-label="번역 항목"] [role="tab"]')].find(b=>b.textContent.trim()===${JSON.stringify(field.tab)}))`;
        await evaluate(`${tab}.click()`);
      }
      await wait(`!!${visibleButton(field.title)} && JSON.stringify(${valuesInEditor(field)})===${JSON.stringify(JSON.stringify(field.original))}`, "existing four translations loaded");
      await openImport(field);
      if (field.field === "name") await capture(`.codex-backups/menu-translation-template-${field.kind === "MENU" ? "menu" : "category"}.png`);
      await assertError(templateError);
      assert.deepEqual(await savedValues(field),field.original);
      await ctrlAInsert([field.values[0],...labels.slice(1)].join("\n\n"));
      await assertError(templateError);
      await cancelImport();
      assert.deepEqual(await evaluate(valuesInEditor(field)),field.original);
      await openImport(field);
      const formatError="영어, 일본어, 중국어 간체, 중국어 번체 순서로 빈 줄을 넣어 4개 번역문을 입력해 주세요.";
      for (const invalid of ["",field.values.slice(0,3).join("\n\n"),[...field.values,"extra"].join("\n\n"),[field.values[0],"",...field.values.slice(2)].join("\n\n")]) {
        await ctrlAInsert(invalid); await assertError(formatError);
      }
      if(field.kind==="MENU"&&field.field==="name") { await ctrlAInsert(["line one\nline two",...field.values.slice(1)].join("\n\n"));await assertError("메뉴명 번역은 언어마다 한 줄로 입력해 주세요."); }
      await ctrlAInsert(field.values.join("\n\n"));
      await evaluate(`${popButton("적용")}.click()`);
      await wait(`(${dialog})?.innerText.includes('기존 번역 내용이 변경됩니다.')`,"existing translation overwrite confirmation");
      await evaluate(`${popButton("취소")}.click()`);
      await wait(`(${input})?.value===${JSON.stringify(field.values.join("\n\n"))}`,"confirmation cancel retains pasted text");
      assert.deepEqual(await evaluate(valuesInEditor(field)),field.original);
      await evaluate(`${popButton("적용")}.click()`);
      await wait(`!!${popButton("확인")}`,"second overwrite confirmation");
      await evaluate(`${popButton("확인")}.click()`);
      await wait(`!${dialog} && JSON.stringify(${valuesInEditor(field)})===${JSON.stringify(JSON.stringify(field.values))}`,"applied to draft only in language order");
      assert.deepEqual(await savedValues(field),field.original);
      await openImport(field); await cancelImport();
      assert.deepEqual(await evaluate(valuesInEditor(field)),field.values);
      await evaluate(`${visibleButton("전체 번역 저장")}.click()`);
      await wait(`document.body.innerText.includes('4개 언어 번역을 저장했습니다.') && !${visibleButton("전체 번역 저장")}`,"existing explicit save completes");
      assert.deepEqual(await savedValues(field),field.values);
      console.log(`PASS ${field.kind}/${field.field} template, Ctrl+A, multiline insertion, invalid blocks, untouched/partial marker, confirmation cancel/confirm, reopen, draft-only and explicit save`);
    }
    await selectMenu();
    for (const field of fields.filter(f=>f.kind==="MENU")) {
      await evaluate(`([...document.querySelectorAll('[role="tab"]')].find(b=>b.textContent.trim()===${JSON.stringify(field.tab)})).click()`);
      await wait(`!!${visibleButton(field.title)} && JSON.stringify(${valuesInEditor(field)})===${JSON.stringify(JSON.stringify(field.values))}`,"saved menu translation reload");
    }
    await selectCategory();
    const category = fields.at(-1);
    await wait(`JSON.stringify(${valuesInEditor(category)})===${JSON.stringify(JSON.stringify(category.values))}`,"saved category translation reload");
    await openImport(category); await cancelImport();
    console.log("PASS existing five fields reloaded from actual TEST database after explicit save");
  });
} finally {
  try {
    if (menuId) await db.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?",[menuId,tag]);
    if (categoryId) await db.execute("DELETE FROM menu_categories WHERE category_id=? AND pos_name=?",[categoryId,categoryName]);
    if (staffId) {
      await db.execute("DELETE FROM staff_sessions WHERE staff_id=?",[staffId]);
      await db.execute("DELETE FROM program_trust_tokens WHERE enrolled_by_staff_id=?",[staffId]);
      await db.execute("DELETE FROM audit_logs WHERE staff_id=?",[staffId]);
      await db.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?",[staffId,tag]);
    }
    if (baseline) assert.deepEqual(await snapshot(),baseline,"original menus, categories, source and translation rows must remain unchanged");
    console.log("PASS temporary TEST records cleaned up and original data hashes match");
  } finally { await db.end(); }
}
