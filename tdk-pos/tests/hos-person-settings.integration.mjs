import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Development DB only");
const base = new URL(process.env.TDK_PROMOTION_TEST_BASE_URL ?? "http://localhost:3000");
assert.ok(["localhost", "127.0.0.1"].includes(base.hostname) && base.protocol === "http:");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
const query = async (sql, args = []) => (await db.execute(sql, args))[0];
const hash = value => createHash("sha256").update(value).digest("hex");
const keys = ["adult-label", "adult-age-guidance", "child-label", "child-age-guidance"].map(key => `hos.person-settings.${key}`);
const originalSettings = new Map();
const fixture = { staffId: null, tableId: null, sessionId: null, trustIds: [], sessionIds: [] };
const tag = `ZZHPS${randomBytes(5).toString("hex")}`;

async function credential(program, sessionType) {
  const trust = randomBytes(32).toString("base64url");
  const session = (program === "ADM" ? "admin." : "") + randomBytes(32).toString("base64url");
  const trustId = Number((await query("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES (?,?,?)",
    [program, hash(trust), fixture.staffId])).insertId);
  fixture.trustIds.push(trustId);
  const sessionId = Number((await query("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,?,'ACTIVE')",
    [fixture.staffId, trustId, hash(session), sessionType])).insertId);
  fixture.sessionIds.push(sessionId);
  const prefix = program === "ADM" ? "admin" : program.toLowerCase();
  return `tdk_${prefix}_session=${session}; tdk_${program.toLowerCase()}_trust_${trustId}=${trust}`;
}

async function call(path, { cookie, method = "GET", body } = {}) {
  const response = await fetch(new URL(path, base), { method, cache: "no-store", redirect: "manual",
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { origin: base.origin, "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, data: await response.json().catch(() => null) };
}

try {
  for (const key of keys) originalSettings.set(key, (await query(
    "SELECT setting_value,updated_at,updated_by_staff_id FROM system_settings WHERE setting_key=?", [key]))[0] ?? null);
  fixture.staffId = Number((await query(`INSERT INTO staff (staff_code,name,role,is_active,admin_enabled,hos_enabled,employee_pin_hash)
    VALUES (?,?, 'OWNER',1,1,1,'test-pin')`, [tag, tag])).insertId);
  const adminCookie = await credential("ADM", "ADMIN");
  const hosCookie = await credential("HOS", "HOS");
  fixture.tableId = Number((await query("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,4,1)", [tag])).insertId);
  fixture.sessionId = Number((await query("INSERT INTO table_sessions (table_id,status,session_kind,opened_by_staff_id,person_count,baby_count) VALUES (?,'OPEN','DINE_IN',?,2,1)",
    [fixture.tableId, fixture.staffId])).insertId);

  const read = await call("/api/hos/person-settings", { cookie: hosCookie });
  assert.equal(read.status, 200, JSON.stringify(read.data));
  assert.equal((await call("/api/admin-center/hos/person-settings", { cookie: hosCookie })).status, 401);
  const saved = await call("/api/admin-center/hos/person-settings", { cookie: adminCookie, method: "PUT", body: { settings: {
    adultLabel: "성인 고객", adultAgeGuidance: "14세부터", childLabel: "어린이", childAgeGuidance: "13세까지",
  } } });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal((await call("/api/hos/person-settings", { cookie: hosCookie })).data.settings.childAgeGuidance, "13세까지");
  assert.equal((await call("/api/admin-center/hos/person-settings", { cookie: adminCookie, method: "PUT", body: { settings: {
    adultLabel: " ", adultAgeGuidance: "14세부터", childLabel: "어린이", childAgeGuidance: "13세까지",
  } } })).status, 400);

  await withPromotionChrome({ base, cookie: adminCookie, viewport: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true } }, async ({ navigate, evaluate, wait }) => {
    await navigate("/tdkadm/hos/person-settings");
    await wait(`document.querySelectorAll("input[aria-label]").length === 4 && [...document.querySelectorAll("input[aria-label]")].some(input => input.getAttribute("aria-label") === ${JSON.stringify("성인 명칭")} && input.value === ${JSON.stringify("성인 고객")})`, "ADM people settings form load");
    const form = await evaluate(`(() => ({labels:[...document.querySelectorAll("input[aria-label]")].map(e=>e.getAttribute("aria-label")),
      values:[...document.querySelectorAll("input[aria-label]")].map(e=>e.value), width:document.documentElement.scrollWidth}))()`);
    assert.deepEqual(form.labels, ["성인 명칭", "성인 연령 안내", "아동 명칭", "아동 연령 안내"]);
    assert.deepEqual(form.values, ["성인 고객", "14세부터", "어린이", "13세까지"]);
    await navigate("/tdkadm/menus");
    await navigate("/tdkadm/hos/person-settings");
    await wait(`[...document.querySelectorAll("input[aria-label]")].some(input => input.getAttribute("aria-label") === ${JSON.stringify("성인 명칭")} && input.value === ${JSON.stringify("성인 고객")})`, "persisted ADM settings");
  });

  await withPromotionChrome({ base, cookie: hosCookie, viewport: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true } }, async ({ navigate, evaluate, wait, click, setViewport }) => {
    await navigate("/tdkhos");
    const table = `document.querySelector('[data-hos-table-no="${tag}"]')`;
    await wait(`!!(${table})`, "test HOS table");
    await click(table);
    const action = `document.querySelector('[aria-label=${JSON.stringify(String.fromCharCode(0xC778,0xC6D0,0x20,0xAD00,0xB9AC))}]')`;
    await wait(`!!(${action})`, "HOS people action");
    await click(action);
    const dialog = `document.querySelector('section[aria-label=${JSON.stringify(String.fromCharCode(0xC778,0xC6D0,0x20,0xAD00,0xB9AC))}]')`;
    await wait(`${dialog}?.textContent.includes(String.fromCharCode(0x31,0x33,0xC138,0xAE4C,0xC9C0))`, "server settings in HOS editor");
    assert.equal(await evaluate(`${dialog}.textContent.includes(String.fromCharCode(0xC131,0xC778,0x20,0xACE0,0xAC1D)) && ${dialog}.textContent.includes(String.fromCharCode(0xC5B4,0xB9B0,0xC774))`), true);
    assert.equal(await evaluate(`${dialog}.querySelectorAll("header button").length === 1`), true, "header should keep only the close button");
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
    await wait(`getComputedStyle(${dialog}).transform === "matrix(1, 0, 0, 1, 0, 0)"`, "people sheet enter animation");
    const buttonMetrics = await evaluate(`(() => {
      const dialog = ${dialog};
      const content = dialog?.children[1];
      const boxes = [...(content?.querySelectorAll(":scope > div.rounded-xl") ?? [])];
      const apply = content?.querySelector(":scope > div.pt-2 > button");
      if (boxes.length !== 2 || !apply) return null;
      const lastBox = boxes[1].getBoundingClientRect();
      const button = apply.getBoundingClientRect();
      return { belowChild: button.top >= lastBox.bottom, widthDifference: Math.abs(button.width - lastBox.width),
        gap: button.top - lastBox.bottom, bottomGap: dialog.getBoundingClientRect().bottom - button.bottom,
        height: button.height, panelHeight: dialog.getBoundingClientRect().height, visibleAboveHosNav: button.bottom <= innerHeight - 72 };
    })()`);
    assert.equal(buttonMetrics?.belowChild, true, "Apply must sit directly below the child count box");
    assert.ok(buttonMetrics.widthDifference <= 1, "Apply must match the count box width");
    assert.ok(buttonMetrics.height >= 48 && buttonMetrics.height <= 52, "Apply must be 48–52px tall");
    assert.ok(buttonMetrics.gap >= 20 && buttonMetrics.gap <= 24, "Apply must have 20–24px space below the child box");
    assert.ok(buttonMetrics.bottomGap >= 20 && buttonMetrics.bottomGap <= 24, "People sheet must keep 20–24px below Apply");
    assert.ok(buttonMetrics.panelHeight < 450, "People sheet must size to its content");
    assert.equal(buttonMetrics.visibleAboveHosNav, true, "Apply must stay above the HOS bottom navigation");
    const adultIncrease = `[...${dialog}.querySelectorAll("button[aria-label]")].find(button => button.getAttribute("aria-label").startsWith(String.fromCharCode(0xC131,0xC778,0x20,0xACE0,0xAC1D)) && button.getAttribute("aria-label").includes(String.fromCharCode(0xC778,0xC6D0,0x20,0xC99D,0xAC00)))`;
    const applyButton = `[...${dialog}.querySelectorAll("button")].find(button => button.textContent.trim() === String.fromCharCode(0xC801,0xC6A9))`;
    await click(adultIncrease);
    await click(`${dialog}.querySelector("header button:last-child")`);
    await wait(`${dialog} === null`, "discard and close people editor");
    assert.equal(Number((await query("SELECT person_count FROM table_sessions WHERE session_id=?", [fixture.sessionId]))[0].person_count), 2, "close must discard the draft count");
    await click(action);
    await wait(`!!${dialog}`, "reopen people editor");

    await click(adultIncrease);
    await click(applyButton);
    await wait(`${dialog} === null`, "apply and close people editor");
    assert.equal(Number((await query("SELECT person_count FROM table_sessions WHERE session_id=?", [fixture.sessionId]))[0].person_count), 3,
      "apply must preserve the existing people-count save flow");
    const customerAction = `[...document.querySelectorAll("button[aria-label]")].find(button => button.getAttribute("aria-label").includes(String.fromCharCode(0xACE0,0xAC1D)) && button.getAttribute("aria-label").includes(String.fromCharCode(0xC120,0xD0DD)))`;
    await wait(`!!(${customerAction})`, "customer sheet action");
    await click(customerAction);
    const customerDialog = `document.querySelector('section[aria-label=${JSON.stringify(String.fromCharCode(0xACE0,0xAC1D,0x20,0xC120,0xD0DD))}]')`;
    await wait(`${customerDialog}?.style.height === "67dvh"`, "customer sheet retains its original height");
    await click(`${customerDialog}.querySelector('button[aria-label=${JSON.stringify(String.fromCharCode(0xB2EB,0xAE30))}]')`);
    await wait(`${customerDialog} === null`, "customer sheet closes");

    await setViewport({ width: 320, height: 340, deviceScaleFactor: 1, mobile: true });
    await click(action);
    await wait(`!!${dialog}`, "small-screen people editor");
    await wait(`getComputedStyle(${dialog}).transform === "matrix(1, 0, 0, 1, 0, 0)"`, "small-screen people sheet enter animation");
    const smallScreen = await evaluate(`(() => {
      const dialog = ${dialog};
      const content = dialog?.children[1];
      if (!content) return null;
      content.scrollTop = content.scrollHeight;
      const button = content.querySelector(":scope > div.pt-2 > button");
      const bounds = button?.getBoundingClientRect();
      const contentBounds = content.getBoundingClientRect();
      return { panelHeight: dialog.getBoundingClientRect().height, maxPanelHeight: innerHeight - 72,
        scrollable: content.scrollHeight > content.clientHeight, buttonVisible: Boolean(bounds && bounds.top >= contentBounds.top && bounds.bottom <= contentBounds.bottom),
        pageWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth };
    })()`);
    assert.ok(smallScreen.panelHeight <= smallScreen.maxPanelHeight + 1, "small-screen sheet must stay within available height");
    assert.equal(smallScreen.scrollable, true, "small-screen content must scroll when needed");
    assert.equal(smallScreen.buttonVisible, true, "Apply must be reachable by scrolling the sheet");
    assert.ok(smallScreen.pageWidth <= smallScreen.viewportWidth, "small-screen page must not overflow horizontally");
  });
  console.log("PASS API: ADM owner write, HOS read-only, validation and cross-program persistence");
  console.log("PASS Chrome mobile: ADM form, HOS settings labels/guides, no horizontal overflow, apply and × discard");
} finally {
  await db.beginTransaction();
  try {
    for (const key of keys) {
      const original = originalSettings.get(key);
      if (original) await query("UPDATE system_settings SET setting_value=?,updated_at=?,updated_by_staff_id=? WHERE setting_key=?",
        [original.setting_value, original.updated_at, original.updated_by_staff_id, key]);
      else await query("DELETE FROM system_settings WHERE setting_key=?", [key]);
    }
    if (fixture.sessionId !== null) await query("DELETE FROM table_sessions WHERE session_id=?", [fixture.sessionId]);
    if (fixture.tableId !== null) await query("DELETE FROM dining_tables WHERE table_id=? AND table_no=?", [fixture.tableId, tag]);
    for (const sessionId of fixture.sessionIds) await query("DELETE FROM staff_sessions WHERE staff_session_id=?", [sessionId]);
    for (const trustId of fixture.trustIds) await query("DELETE FROM program_trust_tokens WHERE token_id=?", [trustId]);
    if (fixture.staffId !== null) await query("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [fixture.staffId, tag]);
    await db.commit();
  } catch (error) { await db.rollback(); throw error; }
  await db.end();
}
