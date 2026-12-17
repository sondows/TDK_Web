import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import sharp from "sharp";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL("http://127.0.0.1:3017");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const tag = `BRAND${randomBytes(6).toString("hex")}`, slug = tag.toLowerCase();
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const identifier = Array.from(randomBytes(16), b => alphabet[b % alphabet.length]).join("");
const assetId = randomUUID();
let staffId, tableId, codeId, visitId, webtoonId;
try {
  assert.equal((await db.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  const testServer = await (await fetch(new URL("/api/db-test", base))).json(); assert.equal(testServer.result[0].database_name, "TDK_POS_TEST");
  const storage = path.resolve("../.webtoon-brand-isolated/.pos-runtime/webtoons");
  await mkdir(storage, { recursive: true });
  const bytes = await sharp({ create: { width: 400, height: 3000, channels: 3, background: "#b2ccde" } }).webp().toBuffer();
  await writeFile(path.join(storage, `${assetId}.webp`), bytes, { flag: "wx" });
  let [insert] = await db.execute("INSERT INTO staff (staff_code,name,role,is_active,admin_enabled) VALUES (?,?,'MANAGER',1,1)", [tag, tag]); staffId = Number(insert.insertId);
  [insert] = await db.execute("INSERT INTO webtoons (slug,title_ko,thumbnail_asset_id,content_json,translations_json,qr_enabled,public_enabled) VALUES (?,?,?,?,?,1,1)", [slug, tag, assetId, JSON.stringify([{ id: randomUUID(), assetId, overlays: [] }]), "{}"]); webtoonId = Number(insert.insertId);
  await db.execute("INSERT INTO webtoon_assets (asset_id,webtoon_id,width,height,byte_size,created_by_staff_id) VALUES (?,?,400,3000,?,?)", [assetId, webtoonId, bytes.length, staffId]);
  [insert] = await db.execute("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,8,1)", [tag]); tableId = Number(insert.insertId);
  [insert] = await db.execute("INSERT INTO qr_codes (identifier,management_number,target_type,status,created_by_staff_id) VALUES (?,?,'TABLE_ORDER','IN_USE',?)", [identifier, tag, staffId]); codeId = Number(insert.insertId);
  await db.execute("INSERT INTO qr_table_links (qr_code_id,table_id,assigned_by_staff_id) VALUES (?,?,?)", [codeId, tableId, staffId]);
  [insert] = await db.execute("INSERT INTO table_sessions (table_id,status,session_kind,opened_by_staff_id) VALUES (?,'OPEN','DINE_IN',?)", [tableId, staffId]); visitId = Number(insert.insertId);
  const scan = await fetch(new URL(`/tdkqrs/${identifier}`, base), { redirect: "manual" }); assert.equal(scan.status, 302);
  const cookie = scan.headers.get("set-cookie")?.split(";")[0]; assert.ok(/^tdkon_qr_session=/.test(cookie ?? ""));
  await withPromotionChrome({ base, cookie, viewport: { width: 320, height: 720, deviceScaleFactor: 1, mobile: true } }, async ({ navigate, wait, evaluate, setViewport }) => {
    const checkResize = async (selector, useWindow = false) => {
      for (const [offset, height] of [[0, 44], [20, 38], [40, 32], [150, 32], [100, 32], [20, 38], [0, 44]]) {
        await evaluate(`(() => {const h=document.querySelector(${JSON.stringify(selector)});${useWindow ? "window.scrollTo(0," + offset + ")" : "h.parentElement.scrollTop=" + offset};})()`);
        try { await wait(`(() => { const h=document.querySelector(${JSON.stringify(selector)}); const y=${useWindow ? "window.scrollY" : "h.parentElement.scrollTop"}; return Math.abs(y-${offset}) < 1 && Math.abs(h.getBoundingClientRect().height-${height}) < 1; })()`, `header at ${offset}px`); }
        catch (error) { console.log("Header measurement:", JSON.stringify(await evaluate(`(() => { const h=document.querySelector(${JSON.stringify(selector)}); return {y:${useWindow ? "window.scrollY" : "h.parentElement.scrollTop"},height:h.getBoundingClientRect().height,variable:h.style.getPropertyValue('--webtoon-header-height'),parent:h.parentElement.tagName,parentOverflow:getComputedStyle(h.parentElement).overflowY}; })()`))); throw error; }
        const state = await evaluate(`(() => {const h=document.querySelector(${JSON.stringify(selector)}),r=h.getBoundingClientRect(),s=getComputedStyle(h),row=h.firstElementChild,left=row.firstElementChild.getBoundingClientRect(),right=row.lastElementChild.getBoundingClientRect(); return {top:r.top,height:r.height,background:s.backgroundColor,icon:row.querySelector('svg').getBoundingClientRect().width,brand:parseFloat(getComputedStyle(row.firstElementChild).fontSize),store:parseFloat(getComputedStyle(row.lastElementChild).fontSize),overlap:left.right>right.left,overflow:document.documentElement.scrollWidth>innerWidth};})()`);
        assert.ok(Math.abs(state.top) < 1); assert.equal(state.background, "rgb(223, 232, 242)"); assert.equal(state.overflow, false); assert.equal(state.overlap, false);
        const factor = Math.min(offset, 40) / 40;
        assert.ok(Math.abs(state.icon - (20 - 6 * factor)) < 1); assert.ok(Math.abs(state.brand - (14 - 2 * factor)) < 1); assert.ok(Math.abs(state.store - (12 - 2 * factor)) < 1);
      }
    };
    await navigate("/webtoon");
    await wait(`!!document.querySelector('[data-webtoon-brand-header]') && !!document.querySelector('a[href="/webtoon/${slug}"]')`, "public list");
    for (const [label, brand] of [["한국어", "TDK 웹툰"], ["English", "TDK Comics"], ["日本語", "TDK マンガ"], ["简体中文", "TDK 漫画"], ["繁體中文", "TDK 漫畫"]]) {
      await wait(`!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='文')`, "language button");
      await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='文').click()`);
      await wait(`!!document.querySelector('[role="dialog"]')`, "language dialog");
      await evaluate(`[...document.querySelector('[role="dialog"]').querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(label)})).click()`);
      await wait(`document.querySelector('[data-webtoon-brand-header]')?.textContent.includes(${JSON.stringify(brand)})`, "brand locale");
      const fits = await evaluate(`(() => {const h=document.querySelector('[data-webtoon-brand-header]'), row=h.firstElementChild, a=row.firstElementChild.getBoundingClientRect(), b=row.lastElementChild.getBoundingClientRect();return h.scrollWidth <= h.clientWidth && a.left >= 0 && a.right <= b.left && b.right <= innerWidth && h.textContent.includes('탑동김치찌개')})()`); assert.equal(fits, true);
    }
    await setViewport({ width: 320, height: 360, deviceScaleFactor: 1, mobile: true });
    await checkResize("[data-webtoon-brand-header]", true);
    const publicListSticky = await evaluate(`(() => {const h=document.querySelector('[data-webtoon-brand-header]'),before=h.getBoundingClientRect().top;window.scrollTo(0,200);return {before,after:h.getBoundingClientRect().top,scroll:window.scrollY}})()`);
    assert.ok(publicListSticky.scroll > 0); assert.ok(Math.abs(publicListSticky.before - publicListSticky.after) < 1);
    await setViewport({ width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
    await navigate(`/webtoon/${slug}`);
    await wait(`document.querySelector('h1')?.textContent===${JSON.stringify(tag)} && document.querySelector('img')?.naturalWidth>0`, "public reader image");
    await checkResize("main.fixed [data-webtoon-brand-header]");
    const checkSticky = async () => {
      const result = await evaluate(`(() => {const h=document.querySelector('main.fixed [data-webtoon-brand-header]');const scroll=h.parentElement;const before=h.getBoundingClientRect().top;const image=scroll.querySelector('img').getBoundingClientRect();scroll.scrollTop=800;return {before,after:h.getBoundingClientRect().top,scrollTop:scroll.scrollTop,headerBottom:h.getBoundingClientRect().bottom,imageTop:image.top,position:getComputedStyle(h).position};})()`);
      assert.equal(result.position, "sticky"); assert.ok(result.scrollTop > 0); assert.ok(Math.abs(result.before - result.after) < 1); assert.ok(result.imageTop >= result.headerBottom);
    };
    await checkSticky();
    console.log("PASS public reader sticky, image and five translated headers at 320px");
    await navigate("/qrorder");
    await wait(`!!document.querySelector('[data-qr-bottom-nav] > button:nth-child(2)')`, "QR home menu");
    await evaluate(`document.querySelector('[data-qr-bottom-nav] > button:nth-child(2)').click()`);
    await wait(`!!document.querySelector('[role="dialog"] [data-webtoon-brand-header]') && !!document.querySelector('[role="dialog"] button[aria-label=${JSON.stringify(tag)}]')`, "QR list");
    assert.equal(await evaluate(`document.querySelector('[role="dialog"] [data-webtoon-brand-header]').textContent.includes('탑동김치찌개')`), true);
    await setViewport({ width: 320, height: 360, deviceScaleFactor: 1, mobile: true });
    await checkResize('[role="dialog"] [data-webtoon-brand-header]');
    const listSticky = await evaluate(`(() => {const h=document.querySelector('[role="dialog"] [data-webtoon-brand-header]'),scroll=h.parentElement,before=h.getBoundingClientRect().top;scroll.scrollTop=200;return {before,after:h.getBoundingClientRect().top,scroll:scroll.scrollTop}})()`);
    assert.ok(listSticky.scroll > 0); assert.ok(Math.abs(listSticky.before - listSticky.after) < 1);
    await setViewport({ width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
    await evaluate(`document.querySelector('[role="dialog"] button[aria-label=${JSON.stringify(tag)}]').click()`);
    await wait(`document.querySelector('main.fixed h1')?.textContent===${JSON.stringify(tag)} && document.querySelector('main.fixed img')?.naturalWidth>0`, "QR reader");
    await checkResize("main.fixed [data-webtoon-brand-header]");
    await checkSticky();
    await evaluate(`document.querySelector('main.fixed button[aria-expanded="false"]').click()`);
    await wait(`!!document.querySelector('main.fixed nav button[aria-label="首頁"]') || !!document.querySelector('main.fixed nav button[aria-label="홈"]')`, "reader menu");
    await evaluate(`document.querySelector('main.fixed nav button').click()`);
    await wait(`!document.querySelector('main.fixed h1') && !!document.querySelector('[data-qr-bottom-nav]')`, "return to QR home");
    console.log("PASS QR list, reader sticky, menu and return home");
  });
} finally {
  if (tableId) { await db.execute("DELETE FROM qr_sessions WHERE table_id=?", [tableId]); if (visitId) await db.execute("DELETE FROM table_sessions WHERE session_id=? AND table_id=?", [visitId, tableId]); if (codeId) { await db.execute("DELETE FROM qr_table_links WHERE qr_code_id=? AND table_id=?", [codeId, tableId]); await db.execute("DELETE FROM qr_codes WHERE qr_code_id=? AND identifier=?", [codeId, identifier]); } await db.execute("DELETE FROM dining_tables WHERE table_id=? AND table_no=?", [tableId, tag]); }
  if (webtoonId) await db.execute("DELETE FROM webtoons WHERE webtoon_id=? AND slug=?", [webtoonId, slug]);
  if (staffId) await db.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
  await db.end();
  console.log("Synthetic TEST database fixtures cleaned up");
}
