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
const longName = `긴메뉴명${"가나다라마바사아자차카타파하".repeat(7)}(200g) ${tag}`;
const password = `S!${randomBytes(12).toString("hex")}`, pin = "741852";
const loginId = tag.toLowerCase().replace("_", "");
const makeHash = value => { const salt = randomBytes(16).toString("hex"); return `scrypt$16384$8$1$${salt}$${scryptSync(value, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex")}`; };
const locales = ["en", "ja", "zh-CN", "zh-TW"];
const labels = ["영어", "일어", "중국어간체", "중국어번체"];
const template = labels.join("\n\n");
const templateError = "기본 입력 양식을 실제 번역문으로 변경해 주세요.";
const richOriginValue = (text, boldRanges) => `\u001eTDKON_ORIGIN_RICH_V1:${JSON.stringify({ version: 1, text, boldRanges })}`;
let staffId, categoryId, menuId, secondMenuId, cookie, baseline;
let tableId, codeId, visitId, visitorHash;
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const identifier = Array.from(randomBytes(16), byte => alphabet[byte % alphabet.length]).join("");
const protectedTables = ["menu_categories", "menus", "qr_menu_descriptions", "menu_localization_sources", "menu_localization_entries", "menu_translations", "promotions", "promotion_versions"];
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
const target = field => ({ kind: field.kind, id: field.kind === "MENU" ? field.menuId ?? menuId : categoryId, field: field.field });
const detail = async field => {
  const query = new URLSearchParams({ section: "menu", ...target(field) });
  const result = await call(`/api/admin/localization?${query}`); expect(result, 200, "localization detail");
  return result.data;
};
const savedValues = async field => (await detail(field)).translations.map(row => row.translatedText ?? "");
const batch = (field, before, values) => ({ action: "menu-translation-import", target: target(field), translations: locales.map((locale,index) => ({ locale, text: values[index], sourceHash: before.translations[index].sourceHash, expectedText: before.translations[index].translatedText })) });
const assertCurrent = async field => {
  const latest = await detail(field);
  assert.deepEqual(latest.translations.map(row=>row.translatedText), field.richStoredValues ?? field.values);
  assert.ok(latest.translations.every(row=>row.state==="CURRENT" && row.sourceHash===latest.translations[0].sourceHash));
};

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
  [insert] = await db.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,1000,0,0)", [`${tag}_long`, longName, categoryId]); secondMenuId = Number(insert.insertId);
  await db.execute("INSERT INTO qr_menu_descriptions (menu_id,locale_code,short_description,detail_description,origin_description) VALUES (?,'ko',?,?,?)", [secondMenuId, "긴 메뉴 간단설명", "긴 메뉴 상세설명", "쌀: 국내산"]);
  for (const field of fields) {
    const before = await detail(field);
    for (const [index, locale] of locales.entries()) {
      const row = before.translations[index]; assert.ok(row.sourceHash, "fixture Korean source available");
      if (field.kind === "MENU" && field.field === "name" && locale === "en") {
        await db.execute("INSERT INTO menu_translations (menu_id,language_code,name,description) VALUES (?,?,?,NULL)",[menuId,locale,`Original ${field.kind} ${field.field} ${locale}`]);
        continue;
      }
      const write = await call("/api/admin/localization", { method: "POST", body: { action: "translation", target: target(field), locale, text: `Original ${field.kind} ${field.field} ${locale}`, sourceHash: row.sourceHash, revision: row.revision ?? 0, expectedText: row.translatedText ?? null } });
      expect(write, 200, "fixture existing translation through actual API");
    }
    field.original = await savedValues(field);
    assert.equal(field.original.length, 4);
  }
  // A conflict in the final language occurs after the first three would have been written.
  const firstField = fields[0], firstBaseline = await detail(firstField);
  const failedBatch = batch(firstField, firstBaseline, firstField.values);
  failedBatch.translations[3].expectedText = "simulated stale baseline";
  const beforeFailure = await snapshot();
  expect(await call("/api/admin/localization", { method: "POST", body: failedBatch }), 409, "last-language conflict rolls back batch");
  assert.deepEqual(await snapshot(),beforeFailure);
  const badSource = batch(firstField,firstBaseline,firstField.values); badSource.translations[3].sourceHash="a".repeat(64);
  expect(await call("/api/admin/localization",{method:"POST",body:badSource}),409,"last-language source conflict rolls back batch");
  assert.deepEqual(await snapshot(),beforeFailure);
  for (const invalid of [batch(firstField,firstBaseline,[labels[0],...firstField.values.slice(1)]), {...batch(firstField,firstBaseline,firstField.values),translations:failedBatch.translations.slice(0,3)}]) {
    expect(await call("/api/admin/localization",{method:"POST",body:invalid}),400,"malformed batch rejected");
    assert.deepEqual(await snapshot(),beforeFailure);
  }
  expect(await call("/api/admin/localization",{method:"POST",body:batch(firstField,firstBaseline,firstField.values),auth:null}),401,"batch requires real admin session");
  console.log("PASS atomic rollback on fourth language conflict, source mismatch, malformed batch and authentication");
  console.log("PASS TEST identity, actual ADM login and temporary Korean sources plus existing four translations");

  await withPromotionChrome({ base, cookie, viewport: { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, commandTimeoutMs: 55000 }, async ({ navigate, wait, evaluate, send, screenshot, setViewport }) => {
    const dialogTitles = [`${menuName} 외국어 불러오기`, `${longName} 외국어 불러오기`, "외국어 불러오기", "행사이름 불러오기"];
    const dialog = `([...document.querySelectorAll('dialog[open]')].find(d=>${JSON.stringify(dialogTitles)}.includes(d.querySelector('h2,h3')?.textContent.trim())))`;
    const input = `(${dialog})?.querySelector('textarea')`;
    const visibleButton = text => `([...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled&&b.getClientRects().length>0))`;
    const popButton = text => `([...(${dialog})?.querySelectorAll('button')??[]].find(b=>b.textContent.trim()===${JSON.stringify(text)}))`;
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
      await wait(`(${input})?.value==='' && document.activeElement===(${input})`, `${field.title} empty input and focus`);
      if(field.kind==="MENU") {
        assert.equal(await evaluate(`(${dialog}).querySelector('h2').textContent`), `${field.menuId===secondMenuId?longName:menuName} 외국어 불러오기`);
        assert.ok(await evaluate(`(()=>{const h=(${dialog}).querySelector('h2'),r=h.getBoundingClientRect(),d=(${dialog}).getBoundingClientRect();return r.left>=d.left&&r.right<=d.right&&h.scrollWidth<=h.clientWidth+1&&getComputedStyle(h).whiteSpace==='normal'})()`), "long title wraps within dialog");
      }
      assert.equal(await evaluate(`(${input}).placeholder`), template);
      assert.ok(await evaluate(`(${input}).matches(':placeholder-shown')`), "native placeholder visible while focused");
      assert.ok(await evaluate(`getComputedStyle(${input},'::placeholder').color!==getComputedStyle(${input}).color`), "placeholder has distinct muted color");
      const point = await evaluate(`(()=>{const r=(${input}).getBoundingClientRect();return {x:r.left+20,y:r.top+20}})()`);
      await send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 });
      assert.ok(await evaluate(`(${input}).value==='' && (${input}).matches(':placeholder-shown')`), "click preserves empty placeholder");
    };
    const insertDirectly = async text => {
      assert.ok(await evaluate(`(${input}).value==='' && document.activeElement===(${input})`));
      await send("Input.insertText", { text });
      await wait(`(${input})?.value===${JSON.stringify(text)} && !(${input}).matches(':placeholder-shown')`, "direct multiline insertion hides placeholder without selection");
    };
    const pasteClipboard = async (element, plain, html) => evaluate(`(()=>{const element=${element};element.focus();if(element.isContentEditable){const range=document.createRange();range.selectNodeContents(element);const selection=getSelection();selection.removeAllRanges();selection.addRange(range)}const clipboard=new DataTransfer();clipboard.setData('text/plain',${JSON.stringify(plain)});clipboard.setData('text/html',${JSON.stringify(html)});const event=new ClipboardEvent('paste',{clipboardData:clipboard,bubbles:true,cancelable:true});element.dispatchEvent(event);return event.defaultPrevented})()`);
    const assertPlaceholder = async () => assert.ok(await evaluate(`(${input}).value==='' && (${input}).matches(':placeholder-shown')`), "clearing restores native placeholder");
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
    const selectMenu = async (name=menuName, reload=true, field=fields[0]) => {
      if(reload) await navigate("/tdkadm/information/menu");
      const row = `([...document.querySelectorAll('aside[aria-label="메뉴 목록"] button')].find(b=>b.firstElementChild?.textContent===${JSON.stringify(name)}))`;
      await wait(`!!${row} && Object.keys(${row}).some(k=>k.startsWith('__reactProps'))`, "hydrated TEST menu list");
      await evaluate(`${row}.click()`);
      await wait(`document.querySelector('[aria-label="메뉴 설명 편집"] h2')?.textContent===${JSON.stringify(name)}`, "selected temporary menu");
      await selectTab(field);
      await wait(`!!${visibleButton(field.title)}`, "selected translation loaded");
    };
    const selectTab = async field => evaluate(`([...document.querySelectorAll('[role="tablist"][aria-label="번역 항목"] [role="tab"]')].find(b=>b.textContent.trim()===${JSON.stringify(field.tab)})).click()`);
    const editEnglish = async (field,text) => {
      const element = `(${visibleButton(field.title)}).parentElement.querySelector('[aria-label="영어 번역"]')`;
      await evaluate(`(()=>{const e=${element};Object.getOwnPropertyDescriptor(e.tagName==='INPUT'?HTMLInputElement.prototype:HTMLTextAreaElement.prototype,'value').set.call(e,${JSON.stringify(text)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
      await wait(`(${element}).value===${JSON.stringify(text)}`,"manual input change");
    };
    const postCount = () => evaluate("window.__menuImportPosts");
    const watchPosts = () => evaluate(`window.__menuImportPosts=0;{const original=window.fetch;window.fetch=(...args)=>{if(args[1]?.method==='POST'&&JSON.parse(args[1].body??'{}').action==='menu-translation-import')window.__menuImportPosts++;return original(...args)}}`);
    const selectCategory = async () => {
      await navigate("/tdkadm/menus/categories");
      const row = `([...document.querySelectorAll('article')].find(a=>[...a.querySelectorAll('input')].some(i=>i.value===${JSON.stringify(categoryName)})))`;
      const action = `([...(${row})?.querySelectorAll('button')??[]].find(b=>b.textContent.trim()==='외국어 등록'))`;
      await wait(`!!${action} && Object.keys(${action}).some(k=>k.startsWith('__reactProps'))`, "hydrated temporary category row");
      await evaluate(`${action}.click()`);
      await wait(`!!${visibleButton("외국어 불러오기")}`, "category translation editor loaded");
    };

    await selectMenu();
    await watchPosts();
    const manualField = fields[1], manualText = "Manual short draft\nNot automatically saved";
    await selectTab(manualField); await wait(`!!${visibleButton(manualField.title)}`,"short translation loaded");
    await editEnglish(manualField,manualText);
    assert.deepEqual(await savedValues(manualField),manualField.original);
    await selectTab(fields[0]);
    for (const field of fields) {
      if (field.kind === "CATEGORY") await selectCategory();
      else await selectTab(field);
      await wait(`!!${visibleButton(field.title)} && JSON.stringify(${valuesInEditor(field)})===${JSON.stringify(JSON.stringify(field.original))}`, "existing four translations loaded");
      if (field.kind === "MENU" && field.field === "name") assert.ok(await evaluate(`(${visibleButton(field.title)}).parentElement.innerText.includes('기존 번역 확인 필요')`), "legacy translation status initially displayed");
      await openImport(field);
      const capturePrefix = ".codex-backups/menu-translation-immediate";
      if (field.kind === "MENU" && field.field === "name") await capture(`${capturePrefix}-empty.png`);
      await insertDirectly(field.values.join("\n\n"));
      if (field.kind === "MENU" && field.field === "name") await capture(`${capturePrefix}-filled.png`);
      await ctrlAInsert(""); await assertPlaceholder();
      const formatError="영어, 일본어, 중국어 간체, 중국어 번체 순서로 빈 줄을 넣어 4개 번역문을 입력해 주세요.";
      await assertError(formatError);
      await ctrlAInsert(template);
      await assertError(templateError);
      assert.deepEqual(await savedValues(field),field.original);
      await ctrlAInsert([field.values[0],...labels.slice(1)].join("\n\n"));
      await assertError(templateError);
      await cancelImport();
      assert.deepEqual(await evaluate(valuesInEditor(field)),field.original);
      await openImport(field);
      for (const invalid of ["",field.values.slice(0,3).join("\n\n"),[...field.values,"extra"].join("\n\n"),[field.values[0],"",...field.values.slice(2)].join("\n\n")]) {
        await ctrlAInsert(invalid); await assertError(formatError);
      }
      if(field.kind==="MENU"&&field.field==="name") { await ctrlAInsert(["line one\nline two",...field.values.slice(1)].join("\n\n"));await assertError("메뉴명 번역은 언어마다 한 줄로 입력해 주세요."); }
      await ctrlAInsert(field.values.join("\n\n"));
      await evaluate(`${popButton("적용")}.click()`);
      await wait(`(${dialog})?.innerText.includes('기존 번역 내용이 변경됩니다.')`,"existing translation overwrite confirmation");
      if(field.kind==="MENU") assert.equal(await evaluate(`(${dialog}).querySelector('h2').textContent`),`${menuName} 외국어 불러오기`);
      if(field.kind==="MENU"&&field.field==="name") await capture(`${capturePrefix}-confirm.png`);
      await evaluate(`${popButton("취소")}.click()`);
      await wait(`(${input})?.value===${JSON.stringify(field.values.join("\n\n"))}`,"confirmation cancel retains pasted text");
      assert.deepEqual(await evaluate(valuesInEditor(field)),field.original);
      await evaluate(`${popButton("적용")}.click()`);
      await wait(`!!${popButton("확인")}`,"second overwrite confirmation");
      const count = field.kind==="MENU" ? await postCount() : 0;
      const others = await Promise.all(fields.filter(other=>other!==field).map(savedValues));
      await evaluate(`(()=>{const button=${popButton("확인")};button.click();button.click()})()`);
      await wait(`!${dialog} && JSON.stringify(${valuesInEditor(field)})===${JSON.stringify(JSON.stringify(field.values))}`,"import applied in language order");
      if(field.kind==="MENU") {
        await assertCurrent(field);
        assert.equal(await postCount(),count+1,"only one batch request after double click");
        assert.deepEqual(await Promise.all(fields.filter(other=>other!==field).map(savedValues)),others,"other translation fields unchanged");
        await wait(`document.body.innerText.includes('4개 언어 번역을 저장했습니다.') && !${visibleButton("전체 번역 저장")}`,"immediate save verified and manual save disabled");
        assert.ok(await evaluate(`!(${visibleButton(field.title)}).parentElement.innerText.match(/미번역|기존 번역 확인 필요|원문 변경/)`),"translation status updated immediately");
        if(field.field==="name") {
          await setViewport({width:1280,height:1050,deviceScaleFactor:1,mobile:false});
          await wait(`document.querySelector('[aria-label="메뉴 설명 편집"] [role="status"]')?.getBoundingClientRect().bottom<=innerHeight`,"saved feedback in screenshot viewport");
          await capture(`${capturePrefix}-saved.png`);
          await setViewport({width:1280,height:900,deviceScaleFactor:1,mobile:false});
        }
        const unchangedBefore=await snapshot();
        await openImport(field); await insertDirectly(field.values.join("\n\n"));
        await evaluate(`${popButton("적용")}.click()`);
        await wait(`!${dialog}`,"identical current translations close without confirmation");
        assert.equal(await postCount(), count+1,"identical input sends no POST");
        assert.deepEqual(await snapshot(),unchangedBefore,"identical current input does not update database metadata");
        if(field.field==="name") {
          await selectTab(manualField); await wait(`(${valuesInEditor(manualField)})[0]===${JSON.stringify(manualText)}`,"other tab unsaved draft preserved");
          assert.deepEqual(await savedValues(manualField),manualField.original);
          await evaluate(`${visibleButton("전체 번역 저장")}.click()`);
          await wait(`document.body.innerText.includes('1개 언어 번역을 저장했습니다.') && !${visibleButton("전체 번역 저장")}`,"manual save remains functional");
          manualField.original[0]=manualText;
          assert.deepEqual(await savedValues(manualField),manualField.original);
          await selectTab(field);
        }
      } else {
        assert.deepEqual(await savedValues(field),field.original);
        await evaluate(`${visibleButton("전체 번역 저장")}.click()`);
        await wait(`document.body.innerText.includes('4개 언어 번역을 저장했습니다.') && !${visibleButton("전체 번역 저장")}`,"category explicit save unchanged");
        assert.deepEqual(await savedValues(field),field.values);
      }
      await openImport(field); await cancelImport();
      assert.deepEqual(await evaluate(valuesInEditor(field)),field.values);
      if (field.kind === "MENU" && field.field === "origin") {
        const richValues = [
          "Black Pork Shoulder: Korea\nRice: Korea",
          "黒豚肩肉: 韓国\n米: 韓国",
          "黑猪前腿肉：韩国\n大米：韩国",
          "黑豬前腿肉：韓國\n白米：韓國",
        ];
        const clipboardText = richValues.join("\n\n");
        const clipboardHtml = "<p><strong>Black Pork Shoulder</strong>: Korea<br>Rice: Korea</p>" +
          "<p><span style=\"font-weight: 600\">黒豚肩肉</span>: 韓国<br>米: 韓国</p>" +
          "<p><span style=\"font-weight: 800\">黑猪前腿肉</span>：韩国<br>大米：韩国</p>" +
          "<p><b>黑豬前腿肉</b>：韓國<br>白米：韓國</p>";
        await openImport(field);
        assert.equal(await pasteClipboard(input, clipboardText, clipboardHtml), true, "origin import intercepts HTML clipboard formatting");
        await wait(`(${input})?.value===${JSON.stringify(clipboardText)}`, "HTML clipboard plain text and four language separators preserved");
        await evaluate(`${popButton("적용")}.click()`);
        await wait(`!!${popButton("확인")}`, "rich origin import confirms overwrite");
        await evaluate(`${popButton("취소")}.click()`);
        await wait(`(${input})?.value===${JSON.stringify(clipboardText)}`, "cancel keeps the pasted clipboard text");
        assert.deepEqual(await savedValues(field), field.values, "cancel leaves four stored translations unchanged");
        await evaluate(`${popButton("적용")}.click()`);
        await wait(`!!${popButton("확인")}`, "rich origin import reconfirms overwrite");
        await evaluate(`${popButton("확인")}.click()`);
        await wait(`!${dialog} && JSON.stringify(${valuesInEditor(field)})===${JSON.stringify(JSON.stringify(richValues))}`, "rich origin import saved and rendered in language order");
        const ranges = [[0, 19], [0, 4], [0, 5], [0, 5]];
        field.values = richValues;
        field.richStoredValues = richValues.map((text, index) => richOriginValue(text, [ranges[index]]));
        assert.deepEqual(await savedValues(field), field.richStoredValues, "database stores the existing V1 JSON and exact bold ranges");
        await assertCurrent(field);
        console.log("PASS origin HTML clipboard import: four-language order, exact ranges, cancel protection and immediate DB save");
      }
      console.log(`PASS ${field.kind}/${field.field} placeholder, invalid blocks, confirmation cancel/confirm, ${field.kind==="MENU"?"immediate save, status, duplicate protection":"draft-only and explicit save"}`);
    }
    const originField = fields.find(field => field.kind === "MENU" && field.field === "origin");
    await selectMenu(menuName,true,originField);
    await capture(".codex-backups/origin-rich-editors-before-paste.png");
    const koreanOrigin = "돼지고기 국내산\n쌀: 국내산";
    const koreanEditor = "document.querySelectorAll('[aria-label=\"원산지 정보 입력\"]')[0]";
    await evaluate("window.__originPasteScriptRan=false");
    assert.equal(await pasteClipboard(koreanEditor, "Safe", "<strong>Safe</strong><script>window.__originPasteScriptRan=true</script><img src=x onerror=\"window.__originPasteScriptRan=true\">"), true);
    await wait(`(${koreanEditor})?.textContent==='Safe' && (${koreanEditor}).querySelector('strong')?.textContent==='Safe'`, "unsafe HTML is reduced to safe text and bold formatting");
    assert.equal(await evaluate("window.__originPasteScriptRan"), false, "clipboard script and event handlers are never executed");
    assert.equal(await pasteClipboard(koreanEditor, "**돼지고기** 국내산\n쌀: 국내산", "<p><span style=\"font-weight: 700\">돼지고기</span> 국내산<br>쌀: 국내산</p>"), true);
    await wait(`(${koreanEditor})?.textContent===${JSON.stringify(koreanOrigin)} && (${koreanEditor}).querySelector('strong')?.textContent==='돼지고기'`, "Korean origin HTML paste renders bold without markup");
    const koreanSave = `([...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='원산지 저장'))`;
    await wait(`!${koreanSave}.disabled`, "Korean origin rich draft enables save");
    await evaluate(`${koreanSave}.click()`);
    await wait(`${koreanSave}.disabled && document.body.innerText.includes('메뉴 설명을 저장했습니다.')`, "Korean origin rich value saved");
    const [savedKorean] = await db.execute("SELECT origin_description FROM qr_menu_descriptions WHERE menu_id=? AND locale_code='ko'", [menuId]);
    assert.equal(savedKorean[0].origin_description, richOriginValue(koreanOrigin, [[0, 4]]));

    const foreignDocs = [
      { text: "Black Pork Shoulder: Korea\nRice: Korea", bold: "Black Pork Shoulder", html: "", plain: "**Black Pork Shoulder**: Korea\nRice: Korea", range: [0,19] },
      { text: "黒豚肩肉: 韓国\n米: 韓国", bold: "黒豚肩肉", html: "<p><strong>黒豚肩肉</strong>: 韓国<br>米: 韓国</p>", plain: "黒豚肩肉: 韓国\n米: 韓国", range: [0,4] },
      { text: "黑猪前腿肉：韩国\n大米：韩国", bold: "黑猪前腿肉", html: "<p><span style=\"font-weight: 600\">黑猪前腿肉</span>：韩国<br>大米：韩国</p>", plain: "黑猪前腿肉：韩国\n大米：韩国", range: [0,5] },
      { text: "黑豬前腿肉：韓國\n白米：韓國", bold: "黑豬前腿肉", html: "<p><b>黑豬前腿肉</b>：韓國<br>白米：韓國</p>", plain: "黑豬前腿肉：韓國\n白米：韓國", range: [0,5] },
    ];
    const foreignEditors = "[...document.querySelectorAll('[aria-label=\"원산지 정보 입력\"]')].slice(1)";
    await wait(`document.querySelectorAll('[aria-label="원산지 정보 입력"]').length===5`, "Korean and four foreign origin editors loaded");
    for (const [index, doc] of foreignDocs.entries()) {
      const editor = `(${foreignEditors})[${index}]`;
      assert.equal(await pasteClipboard(editor, doc.plain, doc.html), true, `foreign origin clipboard paste ${locales[index]}`);
      await wait(`(${editor}).textContent===${JSON.stringify(doc.text)} && (${editor}).querySelector('strong')?.textContent===${JSON.stringify(doc.bold)}`, `foreign origin ${locales[index]} bold rendering`);
    }
    await capture(".codex-backups/origin-rich-editors-after-paste.png");
    const saveAll = visibleButton("전체 번역 저장");
    await evaluate(`window.__originTranslationBodies=[];{const original=window.fetch;window.fetch=(...args)=>{const body=JSON.parse(args[1]?.body??'{}');if(args[1]?.method==='POST'&&body.action==='translation'){const index=window.__originTranslationBodies.push({body});return original(...args).then(async response=>{window.__originTranslationBodies[index-1].status=response.status;window.__originTranslationBodies[index-1].result=await response.clone().text();return response})}return original(...args)}}`);
    await evaluate(`${saveAll}.click()`);
    await wait("document.body.innerText.includes('4개 언어 번역을 저장했습니다.')", "four foreign rich origin values saved");
    const postedOriginTexts = await evaluate("window.__originTranslationBodies.map(entry=>entry.body.text)");
    assert.deepEqual(postedOriginTexts, originField.richStoredValues, `individual origin save requests carry each exact V1 value: ${JSON.stringify(await evaluate("window.__originTranslationBodies"))}`);
    originField.values = foreignDocs.map(doc => doc.text);
    originField.richStoredValues = foreignDocs.map(doc => richOriginValue(doc.text, [doc.range]));
    assert.deepEqual(await savedValues(originField), originField.richStoredValues, "each language stores its own exact rich range");
    await assertCurrent(originField);
    await selectMenu(menuName,true,originField);
    await wait(`JSON.stringify(${valuesInEditor(originField)})===${JSON.stringify(JSON.stringify(originField.values))}`, "all rich foreign values survive page reload");
    console.log("PASS Korean and four foreign editors: HTML/CSS/Markdown paste, V1 storage and reload");

    await selectMenu();
    for (const field of fields.filter(f=>f.kind==="MENU")) {
      await evaluate(`([...document.querySelectorAll('[role="tab"]')].find(b=>b.textContent.trim()===${JSON.stringify(field.tab)})).click()`);
      await wait(`!!${visibleButton(field.title)} && JSON.stringify(${valuesInEditor(field)})===${JSON.stringify(JSON.stringify(field.values))}`,"saved menu translation reload");
    }
    await selectMenu(longName,false,fields[0]);
    await watchPosts();
    for(const field of fields.filter(f=>f.kind==="MENU")) {
      const fresh={...field,menuId:secondMenuId};
      delete fresh.richStoredValues;
      await selectTab(fresh); await wait(`!!${visibleButton(fresh.title)}`,"untranslated menu field loaded");
      assert.deepEqual(await savedValues(fresh),["","","",""]);
      assert.ok(await evaluate(`(${visibleButton(fresh.title)}).parentElement.innerText.includes('미번역')`));
      const before=await postCount();
      await openImport(fresh); await insertDirectly(fresh.values.join("\n\n"));
      if(fresh.field==="name")await capture(".codex-backups/menu-translation-immediate-long-name.png");
      await evaluate(`${popButton("적용")}.click()`);
      await wait(`!${dialog} && JSON.stringify(${valuesInEditor(fresh)})===${JSON.stringify(JSON.stringify(fresh.values))}`,"new translation saved without confirmation");
      await assertCurrent(fresh);assert.equal(await postCount(),before+1);
    }
    const raceField={...fields[0],menuId:secondMenuId}, raceBefore=await detail(raceField);
    const competingValues=[["Race A English","競合 A","竞争 A","競爭 A"],["Race B English","競合 B","竞争 B","競爭 B"]];
    const requests=competingValues.map(values=>batch(raceField,raceBefore,values));
    const [raceA,raceB,concurrentRead]=await Promise.all([...requests.map(body=>call("/api/admin/localization",{method:"POST",body})),detail(raceField)]);
    assert.deepEqual([raceA.response.status,raceB.response.status].sort(),[200,409]);
    const winner=raceA.response.status===200?0:1;
    assert.deepEqual(await savedValues(raceField),competingValues[winner],"one full concurrent batch wins");
    assert.ok([raceField.values,competingValues[winner]].some(values=>JSON.stringify(values)===JSON.stringify(concurrentRead.translations.map(row=>row.translatedText))),"read sees one complete batch snapshot");
    const replayBefore=await snapshot();
    expect(await call("/api/admin/localization",{method:"POST",body:requests[winner]}),200,"idempotent retry of committed batch");
    assert.deepEqual(await snapshot(),replayBefore,"idempotent server replay preserves row metadata");
    console.log("PASS concurrent batch conflict, consistent read and idempotent replay");
    await selectMenu(menuName,false,fields[0]);
    assert.deepEqual(await evaluate(valuesInEditor(fields[0])),fields[0].values);
    console.log("PASS long menu title, untranslated four fields saved on Apply, menu switch and reload");

    // External source change invalidates a saved translation. Identical text must be re-confirmed against the new source hash.
    const short=fields[1], shortBefore=await detail(short);
    expect(await call("/api/admin/localization",{method:"POST",body:{action:"source",target:target(short),text:"새 외국인용 간단설명",revision:shortBefore.sourceRevision}}),200,"change source revision");
    await selectMenu(menuName,true,short);
    assert.ok(await evaluate(`(${visibleButton(short.title)}).parentElement.innerText.includes('원문 변경')`));
    await openImport(short); await insertDirectly(short.values.join("\n\n"));
    await evaluate(`${popButton("적용")}.click()`); await wait(`!${dialog}`,"identical stale text verified against new source");
    await assertCurrent(short);
    assert.equal((await detail(short)).sourceRevision,shortBefore.sourceRevision+1);
    console.log("PASS stale source revision and unchanged text confirmation");

    const name=fields[0]; await selectTab(name);await wait(`!!${visibleButton(name.title)}`,"name editor loaded");
    const inputValues=["New corrected English","新しい名前","新菜单","新菜單"];
    await openImport(name);await insertDirectly(inputValues.join("\n\n"));
    await evaluate(`${popButton("적용")}.click()`);await wait(`!!${popButton("확인")}`,"conflict test confirmation");
    const latest=await detail(name), concurrent=latest.translations[3];
    expect(await call("/api/admin/localization",{method:"POST",body:{action:"translation",target:target(name),locale:"zh-TW",text:"並行編輯",sourceHash:concurrent.sourceHash,expectedText:concurrent.translatedText}}),200,"concurrent translation edit");
    const conflictBefore=await snapshot();
    await evaluate(`${popButton("확인")}.click()`);
    await wait(`(${input})?.value===${JSON.stringify(inputValues.join("\n\n"))} && !!${popButton("적용")} && !${popButton("적용")}.disabled && (${dialog}).innerText.includes('원문 또는 번역이 변경되었습니다.')`,"failed save keeps popup input and retry button");
    assert.deepEqual(await snapshot(),conflictBefore,"failed import leaves concurrent data and other languages intact");
    await cancelImport(); await selectMenu(menuName,true,name);
    await openImport(name);await insertDirectly(inputValues.join("\n\n"));
    await evaluate(`${popButton("적용")}.click()`);await wait(`!!${popButton("확인")}`,"retry confirms latest baseline");
    await evaluate(`${popButton("확인")}.click()`);await wait(`!${dialog}`,"retry saved");
    name.values=inputValues;await assertCurrent(name);
    console.log("PASS conflict failure, popup input retained, unchanged data, retry after reload");

    // The actual QR catalog only exposes enabled, QR-visible fixtures with verified source hashes.
    await db.execute("UPDATE menu_categories SET is_active=1 WHERE category_id=? AND pos_name=?",[categoryId,categoryName]);
    await db.execute("UPDATE menus SET is_active=1,is_qr_visible=1 WHERE menu_id=? AND menu_code=?",[menuId,tag]);
    const catalog=await call("/api/qr/menu-catalog",{auth:null});expect(catalog,200,"actual customer QR catalog");
    assert.ok(catalog.data.menus.some(menu=>menu.menuId===menuId&&menu.name===menuName));
    for(const field of fields.filter(f=>f.kind==="MENU"))assert.deepEqual(catalog.data.translations[`M:${menuId}:${field.field}`],Object.fromEntries(locales.map((locale,index)=>[locale,(field.richStoredValues ?? field.values)[index]])));
    let [insert] = await db.execute("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,8,1)",[tag]); tableId=Number(insert.insertId);
    [insert] = await db.execute("INSERT INTO qr_codes (identifier,management_number,target_type,status,created_by_staff_id) VALUES (?,?,'TABLE_ORDER','IN_USE',?)",[identifier,tag,staffId]); codeId=Number(insert.insertId);
    await db.execute("INSERT INTO qr_table_links (qr_code_id,table_id,assigned_by_staff_id) VALUES (?,?,?)",[codeId,tableId,staffId]);
    [insert] = await db.execute("INSERT INTO table_sessions (table_id,status,session_kind,opened_by_staff_id) VALUES (?,'OPEN','DINE_IN',?)",[tableId,staffId]); visitId=Number(insert.insertId);
    const scan=await fetch(new URL(`/tdkqrs/${identifier}`,base),{redirect:"manual",signal:AbortSignal.timeout(30000)});
    assert.equal(scan.status,302,"actual customer scan");
    const qrCookie=scan.headers.get("set-cookie")?.split(";")[0];assert.ok(/^tdkon_qr_session=/.test(qrCookie??""));
    await withPromotionChrome({base,cookie:qrCookie,viewport:{width:390,height:844,deviceScaleFactor:1,mobile:true},commandTimeoutMs:55000},async({navigate,wait,evaluate,send,screenshot})=>{
      const nav=`document.querySelector('[data-qr-bottom-nav]')`;
      const card=`document.querySelector('[data-qr-category="${categoryId}"] article')`;
      const detailSheet=`document.querySelector('section[aria-modal="true"][aria-label=${JSON.stringify(menuName)}]')`;
      const customerLanguages=[["ko","한국어","원산지정보"],["en","English","Origin"],["ja","日本語","原産地"],["zh-CN","简体中文","原产地"],["zh-TW","繁體中文","產地資訊"]];
      try {
        for (const [locale,label,originLabel] of customerLanguages) {
          await navigate("/qrorder");
          await wait(`!!${nav}?.querySelector('a[href="/qrorder/order"]') && Object.keys(${nav}.children[2]).some(k=>k.startsWith('__reactProps'))`,"actual authenticated QR history");
          if(await evaluate("document.documentElement.lang")!==locale) {
            await evaluate(`${nav}.children[2].click()`);
            await wait(`!!document.querySelector('[aria-labelledby="qr-language-title"]')`,"actual language selection");
            await evaluate(`[...document.querySelectorAll('[aria-labelledby="qr-language-title"] button')].find(b=>b.firstElementChild?.textContent===${JSON.stringify(label)}).click()`);
            await wait(`document.documentElement.lang===${JSON.stringify(locale)}`,"actual customer locale selected");
          }
          await evaluate(`${nav}.querySelector('a[href="/qrorder/order"]').click()`);
          await wait(`location.pathname==='/qrorder/order'&&!!${card}`,"authenticated customer menu page");
          const expected=locale==="ko"?[menuName,"검증용 간단설명","검증용 상세설명\n두 번째 줄",koreanOrigin]:fields.slice(0,4).map(field=>field.values[locales.indexOf(locale)]);
          await wait(`(${card})?.querySelector('strong')?.textContent===${JSON.stringify(expected[0])} && (${card}).textContent.includes(${JSON.stringify(expected[1])})`,"localized name and short description on real card");
          await evaluate(`${card}.querySelector('button').click()`);
          await wait(`(${detailSheet})?.querySelector('h2')?.textContent===${JSON.stringify(expected[0])} && (${detailSheet}).textContent.includes(${JSON.stringify(expected[2])})`,"localized name and detail on real menu sheet");
          await evaluate(`[...(${detailSheet}).querySelectorAll('button')].find(b=>b.querySelector('span')?.textContent===${JSON.stringify(originLabel)}).click()`);
          await wait(`[...document.querySelectorAll('section[role="dialog"] p')].some(p=>p.textContent===${JSON.stringify(expected[3])})`,"localized origin on real origin sheet");
          const expectedBoldOrigin=locale==="ko"?"돼지고기":foreignDocs[locales.indexOf(locale)]?.bold;
          assert.equal(await evaluate(`[...document.querySelectorAll('section[role="dialog"] p')].find(p=>p.textContent===${JSON.stringify(expected[3])})?.querySelector('strong')?.textContent??null`),expectedBoldOrigin,"customer QR origin preserves rich bold text after reload");
          if(locale==="en")await screenshot(".codex-backups/origin-rich-qr-en.png");
        }
        console.log("PASS actual authenticated QR mobile browser: Korean and four foreign locales; menu name, short, detail and origin");
      } finally {
        const cookies=await send("Network.getCookies",{urls:[new URL("/api/qr/cart-events",base).href]}).catch(()=>null);
        const visitor=cookies?.cookies.find(c=>c.name==="tdkon_qr_visit");
        if(visitor)visitorHash=createHash("sha256").update(decodeURIComponent(visitor.value)).digest("hex");
      }
    });
    await db.execute("UPDATE menus SET is_active=0,is_qr_visible=0 WHERE menu_id=? AND menu_code=?",[menuId,tag]);
    await db.execute("UPDATE menu_categories SET is_active=0 WHERE category_id=? AND pos_name=?",[categoryId,categoryName]);
    console.log("PASS actual QR customer catalog all four fields and four languages");
    await selectCategory();
    const category = fields.at(-1);
    await wait(`JSON.stringify(${valuesInEditor(category)})===${JSON.stringify(JSON.stringify(category.values))}`,"saved category translation reload");
    await openImport(category); await cancelImport();
    console.log("PASS existing five fields reloaded from actual TEST database after appropriate save");

    await navigate("/tdkadm/menus/promotions");
    const register = visibleButton("행사 등록");
    await wait(`!!${register} && Object.keys(${register}).some(k=>k.startsWith('__reactProps'))`, "hydrated promotion registration");
    await evaluate(`${register}.click()`);
    const promotion = { title: "행사이름 불러오기", values: ["Buy 2, Get 1 Free", "2個購入で1個無料", "买二送一", "買二送一"] };
    const names = `[...document.querySelectorAll('input[aria-label$=" 행사 이름"]')].map(e=>e.value)`;
    const promotionFormatError = "영어, 일본어, 중국어 간체, 중국어 번체 순서로 빈 줄을 넣어 4개의 행사 이름을 입력해 주세요.";
    const promotionsBefore = await snapshot();
    await openImport(promotion);
    await insertDirectly(promotion.values.join("\n\n"));
    await ctrlAInsert(""); await assertPlaceholder();
    await assertError(promotionFormatError);
    for (const invalid of [promotion.values.slice(0,3).join("\n\n"), [...promotion.values,"extra"].join("\n\n")]) {
      await ctrlAInsert(invalid); await assertError(promotionFormatError);
    }
    await ctrlAInsert(template); await assertError(templateError);
    await ctrlAInsert([promotion.values[0],...labels.slice(1)].join("\n\n")); await assertError(templateError);
    await cancelImport();
    assert.deepEqual(await evaluate(names), ["", "", "", ""]);
    await openImport(promotion); await insertDirectly(promotion.values.join("\n\n"));
    await evaluate(`${popButton("적용")}.click()`);
    await wait(`!${dialog} && JSON.stringify(${names})===${JSON.stringify(JSON.stringify(promotion.values))}`, "four promotion names applied to draft");
    await openImport(promotion);
    const updated = ["Special offer", "特別価格", "特惠", "優惠"];
    await insertDirectly(updated.join("\n\n"));
    await evaluate(`${popButton("적용")}.click()`);
    await wait(`!!${popButton("덮어쓰기")}`, "promotion overwrite confirmation");
    await evaluate(`${popButton("취소")}.click()`);
    await wait(`(${input})?.value===${JSON.stringify(updated.join("\n\n"))}`, "promotion confirmation cancellation retains input");
    assert.deepEqual(await evaluate(names), promotion.values);
    await evaluate(`${popButton("적용")}.click()`);
    await wait(`!!${popButton("덮어쓰기")}`, "promotion overwrite confirmation again");
    await evaluate(`${popButton("덮어쓰기")}.click()`);
    await wait(`!${dialog} && JSON.stringify(${names})===${JSON.stringify(JSON.stringify(updated))}`, "promotion overwrite draft");
    await openImport(promotion); await cancelImport();
    assert.deepEqual(await evaluate(names), updated);
    assert.deepEqual(await snapshot(), promotionsBefore, "promotion import does not write any database rows");
    console.log("PASS promotion placeholder, direct insertion, clearing, validation, cancel/reopen, overwrite and draft-only import");
  });
} finally {
  try {
    if(tableId) {
      await db.execute("DELETE FROM qr_order_auth_attempts WHERE table_id=?",[tableId]);
      await db.execute("DELETE FROM qr_table_order_claims WHERE table_id=?",[tableId]);
      await db.execute("DELETE FROM qr_sessions WHERE table_id=?",[tableId]);
      if(visitId) await db.execute("DELETE FROM table_sessions WHERE session_id=? AND table_id=?",[visitId,tableId]);
      if(codeId) {
        await db.execute("DELETE a FROM audit_logs a JOIN qr_codes q ON q.qr_code_id=a.entity_id WHERE a.entity_type='QR_CODE' AND q.qr_code_id=? AND q.identifier=?",[codeId,identifier]);
        await db.execute("DELETE FROM qr_table_links WHERE qr_code_id=? AND table_id=?",[codeId,tableId]);
        await db.execute("DELETE FROM qr_codes WHERE qr_code_id=? AND identifier=?",[codeId,identifier]);
      }
      await db.execute("DELETE FROM dining_tables WHERE table_id=? AND table_no=?",[tableId,tag]);
    }
    if(visitorHash) {
      await db.execute("DELETE FROM qr_visit_sessions WHERE token_hash=? AND NOT EXISTS (SELECT 1 FROM qr_wait_orders WHERE qr_wait_orders.visitor_id=qr_visit_sessions.visitor_id)",[visitorHash]);
      const [[remaining]]=await db.execute("SELECT COUNT(*) n FROM qr_visit_sessions WHERE token_hash=?",[visitorHash]);assert.equal(Number(remaining.n),0);
    }
    if (menuId) await db.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?",[menuId,tag]);
    if (secondMenuId) await db.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?",[secondMenuId,`${tag}_long`]);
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
