import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import sharp from "sharp";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";
import { verifyFinalNoticeBrowser } from "./qr-history-notice-final-browser.mjs";
import { verifyBottomNavigationBrowser } from "./qr-bottom-navigation-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL(process.argv.includes("--isolated") ? "http://127.0.0.1:3017" : "http://localhost:3000");
const bottomNavBrowser = process.argv.includes("--bottom-nav-browser");
const finalBrowser = process.argv.includes("--history-final-browser") || bottomNavBrowser;
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const tag = `QNF2_${randomBytes(6).toString("hex")}`;
const loginId = `qnf${randomBytes(6).toString("hex")}`;
const pin = "741852", password = `S!${randomBytes(12).toString("hex")}`;
const makeHash = value => { const salt = randomBytes(16).toString("hex"); return `scrypt$16384$8$1$${salt}$${scryptSync(value, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex")}`; };
let staffId, imageId, adminCookie, webtoonId; const noticeIds = [], itemIds = [];
let tableId, codeId, visitId;
let initialTvState;
let testVisitorHash;
let baseline;
const visibilityBrowserFailures = [];
const snapshot = async () => {
  const [notices] = await db.query("SELECT * FROM qr_notices ORDER BY notice_id");
  const [items] = await db.query("SELECT * FROM qr_content_items ORDER BY content_item_id");
  const state = { notices, items };
  if (finalBrowser) {
    [state.webtoons] = await db.query("SELECT * FROM webtoons ORDER BY webtoon_id");
    [state.assets] = await db.query("SELECT * FROM webtoon_assets ORDER BY asset_id");
  }
  return createHash("sha256").update(JSON.stringify(state)).digest("hex");
};
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const identifier = Array.from(randomBytes(16), byte => alphabet[byte % alphabet.length]).join("");
const call = async (path, { method = "GET", body, cookie } = {}) => {
  const response = await fetch(new URL(path, base), { method, headers: { origin: base.origin, ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
  const text = await response.text(); let data; try { data = JSON.parse(text); } catch { data = {}; }
  return { status: response.status, data, setCookie: response.headers.get("set-cookie") };
};
const expect = (result, status, label) => assert.equal(result.status, status, `${label}: status ${result.status}, message ${result.data.message ?? ""}`);
try {
  const [[identity]] = await db.query("SELECT DATABASE() AS name"); assert.equal(identity.name, "TDK_POS_TEST");
  const server = await call("/api/db-test"); assert.equal(server.data.result?.[0]?.database_name, "TDK_POS_TEST");
  baseline = await snapshot();
  const [created] = await db.execute("INSERT INTO staff (staff_code,name,role,admin_login_id,is_active,admin_enabled,employee_pin_hash,security_password_hash) VALUES (?,?,'MANAGER',?,1,1,?,?)", [tag, tag, loginId, makeHash(pin), makeHash(password)]);
  staffId = Number(created.insertId);
  const enrolled = await call("/api/admin-center/trust", { method: "POST", body: { loginId, password } });
  expect(enrolled, 200, "trust enrollment");
  const trustCookie = enrolled.setCookie?.split(";")[0]; assert.ok(/^tdk_adm_trust_\d+=/.test(trustCookie ?? ""), "trust cookie missing");
  const login = await call("/api/admin-center/login", { method: "POST", cookie: trustCookie, body: { loginId, pin } });
  expect(login, 200, "admin login");
  const sessionCookie = login.setCookie?.split(";")[0]; assert.ok(/^tdk_admin_session=/.test(sessionCookie ?? ""), "admin session cookie missing");
  const cookie = `${trustCookie}; ${sessionCookie}`;
  adminCookie = cookie;
  console.log("PASS real TEST trust enrollment and PIN login");

  const first = { id: randomUUID(), type: "text", text: `${tag} first`, style: "heading", bold: true, highlight: true, fontSize: "large", align: "center" };
  const second = { id: randomUUID(), type: "text", text: `${tag} second${process.argv.includes("--initial-position") ? "\n긴 안내문 본문입니다.".repeat(35) : ""}`, style: "paragraph", bold: false, highlight: false };
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#2172ac" } }).png().toBuffer();
  const form = new FormData(); form.set("file", new Blob([png], { type: "image/png" }), "fixture.png");
  const imageResponse = await fetch(new URL("/api/admin/qr-notices/images", base), { method: "POST", headers: { cookie, origin: base.origin }, body: form });
  assert.equal(imageResponse.status, 201, "synthetic notice image upload"); imageId = (await imageResponse.json()).assetId;
  const image = { id: randomUUID(), type: "image", assetId: imageId };
  if (finalBrowser) {
    expect(await call("/api/admin/qr-notices", { method: "POST", cookie, body: { title: "  ", blocks: [first] } }), 400, "reject blank registered title");
    expect(await call("/api/admin/qr-content", { method: "POST", cookie, body: { screen: "order_history", position: "top", type: "text", translations: { ko: " \n  " } } }), 400, "reject blank legacy source");
    console.log("PASS blank registered and legacy source rejected");
  }
  const createdNotice = await call("/api/admin/qr-notices", { method: "POST", cookie, body: { title: tag, blocks: [first, image, second] } }); expect(createdNotice, 201, "create notice");
  const noticeId = createdNotice.data.notice.id; noticeIds.push(noticeId);
  let current = await call(`/api/admin/qr-notices/${noticeId}`, { cookie }); expect(current, 200, "read notice");
  const manualTranslations = Object.fromEntries(["en", "ja", "zh-CN", "zh-TW"].map(locale => [locale, { title: { text: `${locale} title`, source: tag }, [first.id]: { text: `${locale} first`, source: first.text } }]));
  const originalRevision = current.data.revision;
  let saved = await call(`/api/admin/qr-notices/${noticeId}`, { method: "PATCH", cookie, body: { revision: originalRevision, manualTranslations } }); expect(saved, 200, "save translations");
  saved = await call(`/api/admin/qr-notices/${noticeId}`, { method: "PATCH", cookie, body: { revision: originalRevision, manualTranslations } }); expect(saved, 409, "stale translation revision");
  current = await call(`/api/admin/qr-notices/${noticeId}`, { cookie }); expect(current, 200, "reload translations");
  for (const locale of ["en", "ja", "zh-CN", "zh-TW"]) assert.equal(current.data.korean.manualTranslations[locale][first.id].text, `${locale} first`);
  saved = await call(`/api/admin/qr-notices/${noticeId}`, { method: "PATCH", cookie, body: { blocks: [second, image, first] } }); expect(saved, 200, "reorder blocks");
  current = await call(`/api/admin/qr-notices/${noticeId}`, { cookie }); assert.equal(current.data.korean.blocks[2].id, first.id); assert.equal(current.data.korean.manualTranslations.en[first.id].text, "en first");
  console.log("PASS notice create/read, four translations, reload, block reorder and stale revision");

  let linked = await call("/api/admin/qr-content", { method: "POST", cookie, body: { screen: "order_history", position: "top", type: "notice", noticeId } }); expect(linked, 201, "create link");
  let item = linked.data.item; itemIds.push(item.id);
  linked = await call(`/api/admin/qr-content/${item.id}`, { method: "PATCH", cookie, body: { revision: item.revision, isActive: true } }); expect(linked, 200, "enable link"); item = linked.data.item;
  expect(await call(`/api/admin/qr-notices/${noticeId}`, { method: "DELETE", cookie }), 409, "linked notice delete protection");
  expect(await call(`/api/admin/qr-content/${item.id}`, { method: "PATCH", cookie, body: { revision: item.revision - 1, isActive: false } }), 409, "link revision conflict");
  const listing = await call("/api/admin/qr-content?screen=order_history&position=top", { cookie }); expect(listing, 200, "list links"); assert.ok(listing.data.items.some(value => value.id === item.id && value.isActive));
  console.log("PASS link create, ON, reload, conflict and linked notice delete protection");
  const areas = [{ screen: "order_history", position: "top", id: item.id }];
  for (const [screen, position] of [["order_history", "bottom"], ["order", "top"]]) {
    const add = await call("/api/admin/qr-content", { method: "POST", cookie, body: { screen, position, type: "notice", noticeId } }); expect(add, 201, `create ${screen} ${position}`); itemIds.push(add.data.item.id);
    const enable = await call(`/api/admin/qr-content/${add.data.item.id}`, { method: "PATCH", cookie, body: { revision: add.data.item.revision, isActive: true } }); expect(enable, 200, `enable ${screen} ${position}`);
    areas.push({ screen, position, id: add.data.item.id });
  }
  const slug = tag.toLowerCase().replaceAll("_", "-");
  let legacyItem, topWebtoon, webtoonAsset;
  if (finalBrowser) {
    const created = await call("/api/admin/webtoons", { method: "POST", cookie, body: { titleKo: tag, slug } });
    expect(created, 201, "create TEST comic");
    webtoonId = Number(created.data.webtoon.id);
    const panelPng = await sharp({ create: { width: 400, height: 600, channels: 3, background: "#e3edd5" } }).png().toBuffer();
    const panelForm = new FormData(); panelForm.set("file", new Blob([panelPng], { type: "image/png" }), "scene.png");
    const upload = await fetch(new URL(`/api/admin/webtoons/${webtoonId}/images`, base), { method: "POST", headers: { cookie, origin: base.origin }, body: panelForm });
    assert.equal(upload.status, 200); webtoonAsset = (await upload.json()).asset.assetId;
    const sceneId = randomUUID(), overlayId = randomUUID();
    const caption = `${tag} 한국어 자막`, overlay = `${tag} 말풍선`;
    const saved = await call(`/api/admin/webtoons/${webtoonId}`, { method: "PUT", cookie, body: {
      revision: created.data.webtoon.revision, slug, titleKo: tag, thumbnailAssetId: webtoonAsset, sceneGapPx: 20,
      panels: [{ id: sceneId, assetId: webtoonAsset, captionKo: caption, captionBox: { x: 10, y: 40, width: 80, height: 30, fontSize: 7, bold: true, color: "#111111" }, overlays: [{ id: overlayId, kind: "BUBBLE", textKo: overlay, x: 10, y: 10, width: 80, fontSize: 4, align: "center", color: "#111111", bubbleEnabled: true, bubbleColor: "#ffffff" }] }, { id: randomUUID(), assetId: webtoonAsset, overlays: [] }],
      translations: { title: { en: { text: `${tag} English comic`, sourceHash: null } }, captions: { [sceneId]: { en: { text: `${tag} English caption`, sourceHash: null } } }, overlays: { [overlayId]: { en: { text: `${tag} English bubble`, sourceHash: null } } } },
    } }); expect(saved, 200, "save TEST comic with captions");
    expect(await call(`/api/admin/webtoons/${webtoonId}/visibility`, { method: "PATCH", cookie, body: { field: "qrEnabled", enabled: true, revision: saved.data.webtoon.revision } }), 200, "enable TEST QR comic");
    const addTop = async body => {
      const created = await call("/api/admin/qr-content", { method: "POST", cookie, body: { screen: "order_history", position: "top", ...body } });
      expect(created, 201, "create extra top fixture"); itemIds.push(created.data.item.id);
      const enabled = await call(`/api/admin/qr-content/${created.data.item.id}`, { method: "PATCH", cookie, body: { revision: created.data.item.revision, isActive: true } });
      expect(enabled, 200, "enable extra top fixture"); return enabled.data.item;
    };
    legacyItem = await addTop({ type: "text", translations: { ko: `\n\n${tag} ${"긴안내문".repeat(32)}\n한국어 원문 전체`, en: `\n${tag} Legacy English heading\nEnglish body`, ja: `${tag} 日本語案内\n本文`, "zh-CN": `${tag} 简体说明\n正文`, "zh-TW": "   " } });
    topWebtoon = await addTop({ type: "webtoon", webtoonId: String(webtoonId) });
  } else {
    const [webtoon] = await db.execute("INSERT INTO webtoons (slug,title_ko,thumbnail_asset_id,content_json,translations_json,qr_enabled,public_enabled) VALUES (?,?,?,?,?,1,0)", [slug, tag, randomUUID(), JSON.stringify([{ id: randomUUID(), assetId: randomUUID(), overlays: [] }]), "{}"]); webtoonId = Number(webtoon.insertId);
  }
  const webtoonLink = await call("/api/admin/qr-content", { method: "POST", cookie, body: { screen: "order_history", position: "bottom", type: "webtoon", webtoonId: String(webtoonId) } }); expect(webtoonLink, 201, "create webtoon link"); itemIds.push(webtoonLink.data.item.id);
  expect(await call(`/api/admin/qr-content/${webtoonLink.data.item.id}`, { method: "PATCH", cookie, body: { revision: webtoonLink.data.item.revision, isActive: true } }), 200, "enable webtoon link");
  const bottomItems = await call("/api/admin/qr-content?screen=order_history&position=bottom", { cookie }); expect(bottomItems, 200, "bottom list");
  const onlySynthetic = bottomItems.data.items.length === 2 && bottomItems.data.items.every(value => [areas[1].id, webtoonLink.data.item.id].includes(value.id));
  if (onlySynthetic) {
    const reorder = await call("/api/admin/qr-content", { method: "PATCH", cookie, body: { screen: "order_history", position: "bottom", items: [...bottomItems.data.items].reverse().map(value => ({ id: value.id, revision: value.revision })) } }); expect(reorder, 200, "mixed reorder");
  } else console.log("SKIP mixed reorder: other TEST content exists in this area");

  let result = await db.execute("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,8,1)", [tag]); tableId = Number(result[0].insertId);
  result = await db.execute("INSERT INTO qr_codes (identifier,management_number,target_type,status,created_by_staff_id) VALUES (?,?,'TABLE_ORDER','IN_USE',?)", [identifier, tag, staffId]); codeId = Number(result[0].insertId);
  await db.execute("INSERT INTO qr_table_links (qr_code_id,table_id,assigned_by_staff_id) VALUES (?,?,?)", [codeId, tableId, staffId]);
  result = await db.execute("INSERT INTO table_sessions (table_id,status,session_kind,opened_by_staff_id) VALUES (?,'OPEN','DINE_IN',?)", [tableId, staffId]); visitId = Number(result[0].insertId);
  if (bottomNavBrowser) await db.execute("UPDATE table_sessions SET person_count=0,baby_count=0,people_count_source='UNSET' WHERE session_id=? AND table_id=?", [visitId, tableId]);
  const scan = await fetch(new URL(`/tdkqrs/${identifier}`, base), { redirect: "manual", signal: AbortSignal.timeout(30000) });
  assert.equal(scan.status, 302, "TEST QR scan redirect");
  const qrCookie = scan.headers.get("set-cookie")?.split(";")[0]; assert.ok(/^tdkon_qr_session=/.test(qrCookie ?? ""), "TEST QR session missing");
  const scanDestination = new URL(scan.headers.get("location"), base);
  const diagnoseHome = process.argv.includes("--diagnose-home");
  const topTitle = "20여년 김치찌개 하나로 지켜온 맛의 비결";
  const bottomTitle = "라면사리 맛있게 먹으려면~";
  let namedWebtoon;
  if (diagnoseHome) {
    const [adminTop, adminBottom, adminSettings, customerTop, customerBottom] = await Promise.all([
      call("/api/admin/qr-content?screen=order_history&position=top", { cookie }),
      call("/api/admin/qr-content?screen=order_history&position=bottom", { cookie }),
      call("/api/admin/qr-title/screens/order_history", { cookie }),
      call("/api/qr/content?screen=order_history&position=top&locale=ko", { cookie: qrCookie }),
      call("/api/qr/content?screen=order_history&position=bottom&locale=ko", { cookie: qrCookie }),
    ]);
    for (const response of [adminTop, adminBottom, adminSettings, customerTop, customerBottom]) expect(response, 200, "named QR home diagnosis");
    const namedNotice = adminTop.data.items.find(value => value.type === "notice" && value.notice?.title === topTitle);
    namedWebtoon = customerBottom.data.items.find(value => value.title === bottomTitle);
    assert.equal(namedNotice?.isActive, false);
    assert.ok(!customerTop.data.items.some(value => value.id === namedNotice.id));
    assert.equal(namedWebtoon?.type, "webtoon");
    assert.equal(adminBottom.data.items.find(value => value.id === namedWebtoon.id)?.isActive, true);
    assert.equal(adminSettings.data.aiDisplay, true);
    assert.equal((await fetch(new URL(namedWebtoon.thumbnailUrl, base))).status, 200, "named webtoon thumbnail");
    console.log("PASS named home saved settings and authenticated HTTP: top OFF, bottom webtoon ON, AI preference ON");
  }
  for (const area of areas) for (const locale of ["ko", "en", "ja", "zh-CN", "zh-TW"]) {
    const customer = await call(`/api/qr/content?screen=${area.screen}&position=${area.position}&locale=${locale}`, { cookie: qrCookie }); expect(customer, 200, `customer content ${locale}`);
    const notice = customer.data.items.find(value => value.id === area.id); assert.ok(notice);
    assert.equal(notice.blocks[0].text, second.text);
    assert.equal(notice.blocks[1].type, "image"); assert.equal(notice.blocks[1].imageUrl, `/api/qr/notices/images/${imageId}`);
    assert.equal(notice.blocks[2].text, locale === "ko" ? first.text : `${locale} first`);
    assert.equal(notice.blocks[2].align, "center");
  }
  assert.equal((await fetch(new URL(`/api/qr/notices/images/${imageId}`, base))).status, 200, "notice image retrieval");
  const bottom = await call("/api/qr/content?screen=order_history&position=bottom&locale=ko", { cookie: qrCookie }); expect(bottom, 200, "mixed bottom");
  const order = bottom.data.items.filter(value => [areas[1].id, webtoonLink.data.item.id].includes(value.id)).map(value => value.id);
  assert.deepEqual(order, onlySynthetic ? [webtoonLink.data.item.id, areas[1].id] : [areas[1].id, webtoonLink.data.item.id]);
  console.log(`PASS mixed notice and webtoon customer HTTP${onlySynthetic ? " and reordered sequence" : " sequence"}`);
  console.log("PASS real TEST QR scan and customer HTTP in three areas and five languages, fallback and style");
  if (finalBrowser) {
    assert.ok(["/qrorder", "/qrorder/order"].includes(scanDestination.pathname), "valid QR customer entry path");
    console.log(`TEST scan destination: ${scanDestination.pathname}, same origin=${scanDestination.origin === base.origin}`);
    const verify = bottomNavBrowser ? verifyBottomNavigationBrowser : verifyFinalNoticeBrowser;
    const failures = await verify({ base, cookie, qrCookie, scanEntryPath: scanDestination.pathname, tag, item, legacyItem, topWebtoon, webtoonId, webtoonAsset, imageId, first, db, tableId, call, expect,
      orderNoticeId: areas.find(area => area.screen === "order")?.id, verifyInitialPosition: process.argv.includes("--initial-position"), orderNoticeBody: second.text,
      onTvState: state => { initialTvState = state; }, onVisitorHash: hash => { testVisitorHash = hash; } });
    visibilityBrowserFailures.push(...failures);
  }
  if (process.argv.includes("--visibility-browser") || process.argv.includes("--visibility-api")) {
    for (const screen of ["order", "order_history"]) {
      const settings = await call(`/api/admin/qr-title/screens/${screen}`, { cookie });
      expect(settings, 200, `AI display preference ${screen}`);
      const key = screen === "order" ? "qr_order_menu_ai_display" : "qr_order_history_ai_display";
      const [[stored]] = await db.execute("SELECT setting_value FROM system_settings WHERE setting_key=?", [key]);
      assert.equal(settings.data.aiDisplay, stored ? stored.setting_value === "1" : screen === "order");
      console.log(`PASS authenticated ADM AI display ${screen}: ${settings.data.aiDisplay}`);
    }
  }
  if (process.argv.includes("--visibility-api")) {
    const ordering = await call("/api/qr/order-auth", { cookie: qrCookie });
    expect(ordering, 200, "authenticated QR ordering status");
    console.log("TEST QR ordering policy", JSON.stringify({ allowed: ordering.data.availability?.allowed, authEnabled: ordering.data.authEnabled, authUnavailable: ordering.data.authUnavailable, representativeState: ordering.data.representativeState }));
    for (const [screen, key] of [["order", "qr_order_menu_ai_display"], ["order_history", "qr_order_history_ai_display"]]) {
      const [[before]] = await db.execute("SELECT setting_value,updated_by_staff_id,updated_at FROM system_settings WHERE setting_key=?", [key]);
      assert.ok(before, "Only exercise existing TEST display preferences");
      try {
        for (const aiDisplay of [false, true]) {
          const response = await call(`/api/admin/qr-title/screens/${screen}`, { method: "PUT", cookie, body: { aiDisplay } });
          expect(response, 200, `save AI display ${screen}`);
          assert.equal(response.data.aiDisplay, aiDisplay);
          const [[stored]] = await db.execute("SELECT setting_value,updated_by_staff_id FROM system_settings WHERE setting_key=?", [key]);
          assert.equal(stored.setting_value, aiDisplay ? "1" : "0");
          assert.equal(Number(stored.updated_by_staff_id), staffId);
          const read = await call(`/api/admin/qr-title/screens/${screen}`, { cookie });
          expect(read, 200, `read saved AI display ${screen}`);
          assert.equal(read.data.aiDisplay, aiDisplay);
        }
        console.log(`PASS TEST authenticated AI display OFF/ON persistence ${screen}`);
      } finally {
        await db.execute("UPDATE system_settings SET setting_value=?,updated_by_staff_id=?,updated_at=? WHERE setting_key=? AND updated_by_staff_id=?", [before.setting_value, before.updated_by_staff_id, before.updated_at, key, staffId]);
        const [[after]] = await db.execute("SELECT setting_value,updated_by_staff_id,updated_at FROM system_settings WHERE setting_key=?", [key]);
        assert.deepEqual(after, before, `Restore TEST preference ${screen}`);
      }
    }
  }
  if (process.argv.includes("--visibility-browser") || process.argv.includes("--fullscreen-notice-browser")) {
    const fullscreenNoticeOnly = process.argv.includes("--fullscreen-notice-browser");
    await withPromotionChrome({ base, cookie: `${cookie}; ${qrCookie}`, viewport: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, commandTimeoutMs: 55000 }, async ({ navigate, wait, evaluate, send, setViewport }) => {
      if (!fullscreenNoticeOnly) try {
        await navigate("/tdkadm/qr/order-title");
        await wait(`!!document.querySelector('button[aria-label="AI 도우미 표시"]')`, "ADM order setting");
        if (await evaluate(`document.querySelector('button[aria-label="AI 도우미 표시"]').getAttribute('aria-checked')==='true'`)) {
          await wait(`document.body.innerText.includes('예산 집행 미준비')`, "ADM runtime reason");
        }
        console.log("PASS authenticated ADM visibility settings and runtime reason");
      } catch (error) {
        visibilityBrowserFailures.push(`ADM: ${error.message}`);
      }
      for (const path of ["/qrorder", "/qrorder/order"]) {
        try {
          await navigate(path);
          const pathContent = path.endsWith("/order") ? areas.find(area => area.screen === "order" && area.position === "top") : item;
          assert.ok(pathContent, `top content link for ${path}`);
          const topNotice = `document.querySelector('[data-qr-top-notice="${pathContent.id}"] > button')`;
          await wait(`!!(${topNotice}) && !document.querySelector('[data-qr-notice-body]')`, `customer notice title only ${path}`);
          if (path.endsWith("/order")) {
            await mkdir(".codex-backups", { recursive: true });
            const beforeImage = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
            await writeFile(".codex-backups/qr-top-notice-before-390.png", Buffer.from(beforeImage.data, "base64"));
          }
          const beforeScroll = await evaluate("scrollY");
          await evaluate(`(${topNotice}).click()`);
          const noticeDialog = `document.querySelector('[data-qr-fullscreen-notice]')`;
          const target = `[...(${noticeDialog}).querySelectorAll('p')].find(p=>p.textContent===${JSON.stringify(first.text)})`;
          await wait(`!!(${target})`, `customer full-screen notice ${path}`);
          assert.ok(await evaluate(`${noticeDialog}.getBoundingClientRect().height>=innerHeight-1`));
          assert.ok(await evaluate(`Math.abs(document.body.getBoundingClientRect().top+${beforeScroll})<=1`), "background document stays at its previous scroll position");
          if (!fullscreenNoticeOnly) assert.equal(await evaluate(`!!document.querySelector('section[aria-label="AI 도우미"]')`), false);
          assert.ok(await evaluate(`!!(${noticeDialog}).querySelector('img[src*="${imageId}"]')`));
          const clip = await evaluate(`(()=>{const r=(${noticeDialog}).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()`);
          const screenshot = await send("Page.captureScreenshot", { format: "png", clip });
          const pixels = await sharp(Buffer.from(screenshot.data, "base64")).removeAlpha().raw().toBuffer();
          assert.ok(pixels.some(value => value < 140), `notice text must be visibly painted ${path}`);
          if (path.endsWith("/order")) await writeFile(".codex-backups/qr-top-notice-after-390.png", Buffer.from((await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false })).data, "base64"));
          await evaluate(`${noticeDialog}.querySelector('header button').click()`);
          await wait(`!${noticeDialog}`, `X close ${path}`);
          assert.ok(await evaluate(`Math.abs(scrollY-${beforeScroll})<=1`), "closing restores exact previous page scroll");
          await evaluate(`(${topNotice}).click();window.history.back()`);
          await wait(`!${noticeDialog}`, `browser back closes notice only ${path}`);
          await send("Page.reload");
          await wait(`!!(${topNotice}) && !document.querySelector('[data-qr-notice-body]')`, `notice titles after reload ${path}`);
          if (path.endsWith("/order")) {
            for (const width of [360, 390, 430]) {
              await setViewport({ width, height: 844, deviceScaleFactor: 1, mobile: true });
              await send("Page.reload");
              await wait(`!!(${topNotice}) && !!document.querySelector('[data-qr-menu-page]')`, `order ready ${width}`);
              await wait(`(()=>{const h=document.querySelector('[data-qr-fixed-hero]')?.getBoundingClientRect(),t=document.querySelector('[data-qr-menu-background-anchor="title"]')?.getBoundingClientRect(),b=document.querySelector('[data-qr-menu-backdrop]')?.getBoundingClientRect();return h&&t&&b&&Math.abs((h.top+h.bottom-t.top-t.bottom)/2)<=1&&Math.abs((t.top+t.bottom)/2-b.top)<=1})()`, `initial center ${width}`);
              assert.ok(await evaluate(`!!document.querySelector('[data-qr-cart-sheet]')`));
              await evaluate(`(${topNotice}).click()`);
              await wait(`!!${noticeDialog} && ${noticeDialog}.querySelector('img[src*="${imageId}"]')?.naturalWidth>0`, `notice content loaded ${width}`);
              assert.ok(await evaluate(`${noticeDialog}.getBoundingClientRect().width>=innerWidth-1 && ${noticeDialog}.getBoundingClientRect().height>=innerHeight-1`), `full viewport ${width}`);
              await evaluate("window.history.back()");
              await wait(`!${noticeDialog}`, `notice closes at ${width}`);
              await wait(`Math.abs((()=>{const h=document.querySelector('[data-qr-fixed-hero]').getBoundingClientRect(),t=document.querySelector('[data-qr-menu-background-anchor="title"]').getBoundingClientRect();return (h.top+h.bottom-t.top-t.bottom)/2})())<=1`, `order position restored ${width}`);
            }
          }
          console.log(`PASS authenticated QR DOM, painted notice and reload ${path}`);
        } catch (error) {
          visibilityBrowserFailures.push(`${path}: ${error.message}`);
        }
      }
    });
  }
  const changed = { ...first, text: `${tag} changed` };
  expect(await call(`/api/admin/qr-notices/${noticeId}`, { method: "PATCH", cookie, body: { blocks: [second, image, changed] } }), 200, "edit source");
  const stale = await call("/api/qr/content?screen=order_history&position=top&locale=en", { cookie: qrCookie }); expect(stale, 200, "stale translation fallback");
  assert.equal(stale.data.items.find(value => value.id === item.id).blocks[2].text, changed.text);
  console.log("PASS source edit falls back for stale translation");
  current = await call(`/api/admin/qr-notices/${noticeId}`, { cookie });
  for (const locale of ["en", "ja", "zh-CN", "zh-TW"]) manualTranslations[locale][first.id].source = changed.text;
  expect(await call(`/api/admin/qr-notices/${noticeId}`, { method: "PATCH", cookie, body: { revision: current.data.revision, manualTranslations } }), 200, "refresh translations");

  if (process.argv.includes("--browser")) await withPromotionChrome({ base, cookie: `${cookie}; ${qrCookie}`, viewport: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true } }, async ({ navigate, wait, evaluate, click, button, send }) => {
    await navigate("/tdkadm/qr/notices");
    await wait(`document.body.innerText.includes(${JSON.stringify(tag)})`, "authenticated notice list");
    try {
      await wait(`(() => { const row = [...document.querySelectorAll('li')].find(e => e.textContent.includes(${JSON.stringify(tag)})); const edit = row?.querySelector('[aria-label="안내문 수정"]'); return !!edit && Object.keys(edit).some(k => k.startsWith('__reactProps')); })()`, "notice list hydration");
    } catch (error) {
      console.log("Browser hydration diagnostics:", JSON.stringify(await evaluate(`({ready:document.readyState, nextPayload:typeof window.__next_f, errors:window.__codexBrowserErrors, scripts:[...document.scripts].filter(s=>s.src).map(s=>new URL(s.src).pathname), resources:performance.getEntriesByType('resource').filter(r=>r.initiatorType==='script').map(r=>({path:new URL(r.name).pathname,status:r.responseStatus,duration:Math.round(r.duration)}))})`)));
      throw error;
    }
    const info = await evaluate(`(() => { const row = [...document.querySelectorAll('li')].find(e => e.textContent.includes(${JSON.stringify(tag)})); const edit = row?.querySelector('[aria-label="안내문 수정"]'); return { row: !!row, edit: !!edit, deleteButton: !!row?.querySelector('[aria-label="안내문 삭제"]'), translation: !![...row.querySelectorAll('button')].find(b => b.textContent.includes('외국어 등록')), hydration: !!edit && Object.keys(edit).some(k => k.startsWith('__reactProps')) }; })()`);
    assert.deepEqual(info, { row: true, edit: true, deleteButton: true, translation: true, hydration: true });
    await evaluate(`([...document.querySelectorAll('li')].find(e => e.textContent.includes(${JSON.stringify(tag)}))).querySelector('[aria-label="안내문 수정"]').click()`);
    await wait(`!!document.querySelector('section[aria-label="안내문 편집"]')`, "notice editor");
    assert.equal(await evaluate(`document.querySelector('section[aria-label="안내문 편집"]').innerText.includes('고객 화면 미리보기')`), false);
    await click(button("닫기", `document.querySelector('section[aria-label="안내문 편집"]')`));
    await evaluate(`([...document.querySelectorAll('li')].find(e => e.textContent.includes(${JSON.stringify(tag)}))).querySelector('button').click()`);
    await wait(`!!document.querySelector('section[aria-label="외국어 등록"] input')`, "translation editor");
    await evaluate(`(() => {const input=[...document.querySelector('section[aria-label="외국어 등록"]').querySelectorAll('label')].find(e=>e.textContent.trim().startsWith('영어')).querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Browser English');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await click(button("전체 번역 저장"));
    await wait(`!document.querySelector('section[aria-label="외국어 등록"]')`, "translation save");
    await evaluate(`([...document.querySelectorAll('li')].find(e => e.textContent.includes(${JSON.stringify(tag)}))).querySelector('button').click()`);
    await wait(`!!document.querySelector('section[aria-label="외국어 등록"] input')`, "translation reopen");
    assert.equal(await evaluate(`document.querySelector('section[aria-label="외국어 등록"] input').value`), "Browser English");
    await click(button("닫기", `document.querySelector('section[aria-label="외국어 등록"]')`));
    console.log("PASS authenticated ADM mobile-emulated editor and translation save/reopen");

    const browserTitle = `${tag} browser`;
    await click(button("+ 안내문 추가"));
    await wait(`!!document.querySelector('section[aria-label="안내문 편집"] textarea')`, "new notice editor");
    await evaluate(`(() => { const section=document.querySelector('section[aria-label="안내문 편집"]'); for (const [element,value,proto] of [[section.querySelector('input'),${JSON.stringify(browserTitle)},HTMLInputElement.prototype],[section.querySelector('textarea'),'browser body',HTMLTextAreaElement.prototype]]) { Object.getOwnPropertyDescriptor(proto,'value').set.call(element,value); element.dispatchEvent(new Event('input',{bubbles:true})); } })()`);
    await click(button("저장", `document.querySelector('section[aria-label="안내문 편집"]')`));
    await wait(`!document.querySelector('section[aria-label="안내문 편집"]') && [...document.querySelectorAll('li')].some(e=>e.textContent.includes(${JSON.stringify(browserTitle)}))`, "browser notice created");
    const browserList = await call("/api/admin/qr-notices", { cookie });
    const browserNotice = browserList.data.notices.find(value => value.title === browserTitle); assert.ok(browserNotice); noticeIds.push(browserNotice.id);
    await evaluate(`([...document.querySelectorAll('li')].find(e => e.textContent.includes(${JSON.stringify(browserTitle)}))).querySelector('[aria-label="안내문 수정"]').click()`);
    await wait(`!!document.querySelector('section[aria-label="안내문 편집"] textarea')`, "browser notice edit");
    await evaluate(`(() => {const el=document.querySelector('section[aria-label="안내문 편집"] textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'browser edited');el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await click(button("저장", `document.querySelector('section[aria-label="안내문 편집"]')`));
    await wait(`!document.querySelector('section[aria-label="안내문 편집"]')`, "browser notice saved");
    const edited = await call(`/api/admin/qr-notices/${browserNotice.id}`, { cookie }); assert.equal(edited.data.korean.blocks[0].text, "browser edited");
    await evaluate(`window.confirm=()=>true; ([...document.querySelectorAll('li')].find(e => e.textContent.includes(${JSON.stringify(browserTitle)}))).querySelector('[aria-label="안내문 삭제"]').click()`);
    await wait(`![...document.querySelectorAll('li')].some(e=>e.textContent.includes(${JSON.stringify(browserTitle)}))`, "browser notice deleted");
    expect(await call(`/api/admin/qr-notices/${browserNotice.id}`, { cookie }), 404, "browser delete verification");
    console.log("PASS authenticated ADM browser notice create, edit and delete");

    await navigate("/tdkadm/qr/title");
    await wait(`document.querySelector('[aria-label="상단 안내문 미리보기"]')?.textContent.includes(${JSON.stringify(changed.text)})`, "home admin notice preview");
    await wait(`document.readyState === 'complete'`, "admin preview resources loaded");
    assert.equal(await evaluate(`!!document.querySelector('[aria-label="상단 안내문 미리보기"] img[src*="${imageId}"]')`), true);
    assert.equal(await evaluate(`!![...document.querySelectorAll('[aria-label="하단 안내문 미리보기"]')].find(e=>e.textContent.includes(${JSON.stringify(changed.text)}) && e.querySelector('button[aria-label=${JSON.stringify(tag)}]'))`), true);
    const previewStyle = await evaluate(`(() => { const p=[...document.querySelector('[aria-label="상단 안내문 미리보기"]').querySelectorAll('p')].find(e=>e.textContent === ${JSON.stringify(changed.text)}); const s=getComputedStyle(p); return {size:s.fontSize,weight:s.fontWeight,align:s.textAlign}; })()`);
    const topManager = `[...document.querySelectorAll('section')].find(s=>s.querySelector('h2')?.textContent.trim()==='상단 안내문')`;
    const bottomManager = `[...document.querySelectorAll('section')].find(s=>s.querySelector('h2')?.textContent.trim()==='하단 안내문')`;
    const contentSwitch = (manager, title) => `(${manager})?.querySelector('button[role="switch"][aria-label=${JSON.stringify(`${title} 표시`)}]')`;
    if (diagnoseHome) {
      await wait(`${contentSwitch(topManager, topTitle)}?.getAttribute('aria-checked') === 'false' && ${contentSwitch(bottomManager, bottomTitle)}?.getAttribute('aria-checked') === 'true'`, "named saved switches in ADM");
      assert.ok(await evaluate(`!!document.querySelector('section[aria-label="AI 도우미"]')`), "AI preference is reflected in the ADM preview");
    }
    await wait(`!!(${topManager})?.querySelector('button[role="switch"][aria-label=${JSON.stringify(`${tag} 표시`)}]')`, "notice manager labels loaded");
    await evaluate(`(${topManager}).querySelector('button[role="switch"][aria-label=${JSON.stringify(`${tag} 표시`)}]').click()`);
    await wait(`!document.querySelector('[aria-label="상단 안내문 미리보기"]')?.textContent.includes(${JSON.stringify(changed.text)})`, "preview notice OFF");
    await wait(`(${topManager}).querySelector('button[role="switch"][aria-label=${JSON.stringify(`${tag} 표시`)}]')?.getAttribute('aria-checked')==='false'`, "notice switch OFF saved");
    await evaluate(`(${topManager}).querySelector('button[role="switch"][aria-label=${JSON.stringify(`${tag} 표시`)}]').click()`);
    await wait(`document.querySelector('[aria-label="상단 안내문 미리보기"]')?.textContent.includes(${JSON.stringify(changed.text)})`, "preview notice ON");
    console.log("PASS ADM home notice preview text and image");

    await navigate("/qrorder");
    const topNoticeButton = `document.querySelector('[data-qr-top-notice="${item.id}"] > button')`;
    await wait(`${topNoticeButton}?.getAttribute('aria-expanded')==='false'`, "customer home notice heading initially collapsed");
    await evaluate(`(${topNoticeButton}).click()`);
    await wait(`document.body?.innerText.includes(${JSON.stringify(changed.text)})`, "customer home notice");
    await wait(`document.querySelectorAll('section[aria-label="매장 안내"]').length >= 2`, "customer home top and bottom");
    await wait(`!!document.querySelector('[data-qr-bottom-nav] > button:nth-child(3)')`, "customer language control");
    await wait(`!!document.querySelector('img[src*="${imageId}"]') && document.querySelector('img[src*="${imageId}"]').naturalWidth > 0`, "customer notice image");
    if (diagnoseHome) assert.equal(await evaluate(`!!document.querySelector('section[aria-label="AI 도우미"]')`), false);
    const customerStyle = await evaluate(`(() => { const p=[...document.querySelectorAll('section[aria-label="매장 안내"] p')].find(e=>e.textContent === ${JSON.stringify(changed.text)}); const s=getComputedStyle(p); return {size:s.fontSize,weight:s.fontWeight,align:s.textAlign}; })()`);
    assert.deepEqual(customerStyle, previewStyle);
    for (const [locale, label] of [["en", "English"], ["ja", "日本語"], ["zh-CN", "简体中文"], ["zh-TW", "繁體中文"], ["ko", "한국어"]]) {
      await evaluate(`document.querySelector('[data-qr-bottom-nav] > button:nth-child(3)').click()`);
      await wait(`!!document.querySelector('[role="dialog"]')`, "language dialog");
      await evaluate(`([...document.querySelector('[role="dialog"]').querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(label)}))).click()`);
      await wait(`document.documentElement.lang === ${JSON.stringify(locale)} && document.body?.innerText.includes(${JSON.stringify(locale === "ko" ? changed.text : `${locale} first`)})`, `customer locale ${locale}`);
    }
    await navigate("/qrorder/order");
    await wait(`document.body?.innerText.includes(${JSON.stringify(changed.text)})`, "customer order top notice");
    console.log("PASS customer mobile-emulated home and order notice, image and live five-language switching");

    if (diagnoseHome) {
      const homeHasBody = `[...document.querySelectorAll('section[aria-label="매장 안내"] p')].some(p => p.textContent === ${JSON.stringify(changed.text)})`;
      const savedState = async (manager, expected) => {
        const selector = contentSwitch(manager, tag);
        await wait(`!!(${selector}) && !(${selector}).disabled`, "synthetic link switch ready");
        await click(selector);
        await wait(`(${selector})?.getAttribute('aria-checked') === '${expected}' && !(${selector}).disabled`, "synthetic link saved");
      };
      await navigate("/tdkadm/qr/title");
      for (const manager of [topManager, bottomManager]) await savedState(manager, false);
      await send("Page.reload");
      await wait(`[${contentSwitch(topManager, tag)},${contentSwitch(bottomManager, tag)}].every(item=>item?.getAttribute('aria-checked')==='false')`, "both OFF settings persisted after reload");
      await navigate("/qrorder");
      const namedCard = `document.querySelector('button[aria-label=${JSON.stringify(bottomTitle)}]')`;
      await wait(`(${namedCard})?.querySelector('img')?.naturalWidth > 0`, "named bottom webtoon with loaded image");
      assert.equal(await evaluate(homeHasBody), false, "OFF top and bottom links must be absent");
      const placement = await evaluate(`(() => {const card=${namedCard}; return {top:card.getBoundingClientRect().top, viewport:innerHeight};})()`);
      await evaluate(`(${namedCard}).scrollIntoView({block:'center'})`);
      await wait(`(() => {const top=(${namedCard}).getBoundingClientRect().top; return top >= 0 && top < innerHeight;})()`, "scroll to real bottom webtoon");
      console.log("PASS real bottom webtoon rendered and reached by scroll", JSON.stringify(placement));
      await navigate("/tdkadm/qr/title");
      for (const manager of [topManager, bottomManager]) await savedState(manager, true);
      await send("Page.reload");
      await wait(`[${contentSwitch(topManager, tag)},${contentSwitch(bottomManager, tag)}].every(item=>item?.getAttribute('aria-checked')==='true')`, "both ON settings persisted after reload");
      await navigate("/qrorder");
      await wait(`${topNoticeButton}?.getAttribute('aria-expanded')==='false'`, "ON top link heading visible in the customer QR");
      await evaluate(`(${topNoticeButton}).click()`);
      await wait(`document.querySelectorAll('section[aria-label="매장 안내"] img[src*="${imageId}"]').length === 2`, "both ON links visible in the customer QR after expanding");
      const mixed = await evaluate(`(() => {const card=${namedCard};const area=card.closest('section[aria-label="매장 안내"]');return Boolean(area?.querySelector('img[src*="${imageId}"]'));})()`);
      assert.ok(mixed, "real webtoon and synthetic notice share the bottom section");
      console.log("PASS synthetic home top and bottom OFF/ON, saved ADM reload, customer refresh and mixed bottom");
    }
  });

  const latest = await call("/api/admin/qr-content?screen=order_history&position=top", { cookie }); item = latest.data.items.find(value => value.id === item.id); assert.ok(item);
  linked = await call(`/api/admin/qr-content/${item.id}`, { method: "PATCH", cookie, body: { revision: item.revision, isActive: false } }); expect(linked, 200, "disable link"); item = linked.data.item;
  const off = await call("/api/qr/content?screen=order_history&position=top&locale=ko", { cookie: qrCookie }); expect(off, 200, "customer OFF content"); assert.equal(off.data.items.some(value => value.id === item.id), false);
  expect(await call(`/api/admin/qr-content/${item.id}?revision=${item.revision}`, { method: "DELETE", cookie }), 200, "unlink");
  for (const area of areas.slice(1)) {
    const list = await call(`/api/admin/qr-content?screen=${area.screen}&position=${area.position}`, { cookie });
    const existing = list.data.items.find(value => value.id === area.id); assert.ok(existing);
    const disabled = await call(`/api/admin/qr-content/${area.id}`, { method: "PATCH", cookie, body: { revision: existing.revision, isActive: false } });
    expect(disabled, 200, "disable link in other area");
    const hidden = await call(`/api/qr/content?screen=${area.screen}&position=${area.position}&locale=ko`, { cookie: qrCookie });
    expect(hidden, 200, "customer OFF in other area");
    assert.ok(!hidden.data.items.some(value => value.id === area.id));
    expect(await call(`/api/admin/qr-content/${area.id}?revision=${disabled.data.item.revision}`, { method: "DELETE", cookie }), 200, "unlink other area");
    const unlinked = await call(`/api/qr/content?screen=${area.screen}&position=${area.position}&locale=ko`, { cookie: qrCookie });
    expect(unlinked, 200, "customer after unlink");
    assert.ok(!unlinked.data.items.some(value => value.id === area.id));
  }
  const bottomList = await call("/api/admin/qr-content?screen=order_history&position=bottom", { cookie });
  const webtoonItem = bottomList.data.items.find(value => value.id === webtoonLink.data.item.id); assert.ok(webtoonItem);
  expect(await call(`/api/admin/qr-content/${webtoonItem.id}?revision=${webtoonItem.revision}`, { method: "DELETE", cookie }), 200, "unlink webtoon");
  expect(await call(`/api/admin/qr-notices/${noticeId}`, { method: "DELETE", cookie }), 200, "delete unlinked notice");
  assert.equal((await fetch(new URL(`/api/qr/notices/images/${imageId}`, base), { cache: "no-store" })).status, 404, "synthetic image removed");
  console.log("PASS OFF, unlink, and delete original");
  assert.deepEqual(visibilityBrowserFailures, [], "Authenticated browser verification failures");
} finally {
  if (tableId && finalBrowser) {
    if (initialTvState) {
      const [[attempt]] = await db.execute("SELECT issuance_id FROM qr_order_auth_attempts WHERE table_id=?", [tableId]);
      if (attempt) await db.execute(`UPDATE tv_qr_auth_code_state SET issuance_id=?,code=?,issued_at=?,last_requested_at=?,expires_at=?,state_version=?,updated_at=?
        WHERE state_id=1 AND ((issuance_id=? AND state_version=?) OR (issuance_id IS NULL AND state_version=?))`,
      [initialTvState.issuance_id, initialTvState.code, initialTvState.issued_at, initialTvState.last_requested_at, initialTvState.expires_at, initialTvState.state_version, initialTvState.updated_at, attempt.issuance_id, Number(initialTvState.state_version) + 1, Number(initialTvState.state_version) + 2]);
    }
    await db.execute("DELETE FROM qr_order_auth_attempts WHERE table_id=?", [tableId]);
    await db.execute("DELETE FROM qr_table_order_claims WHERE table_id=?", [tableId]);
    const [orders] = await db.execute("SELECT o.qr_order_id FROM qr_orders o JOIN qr_sessions s ON s.qr_session_id=o.qr_session_id WHERE s.table_id=? AND o.status='PENDING'", [tableId]);
    for (const order of orders) {
      await db.execute("DELETE FROM qr_order_item_options WHERE qr_order_item_id IN (SELECT qr_order_item_id FROM qr_order_items WHERE qr_order_id=?)", [order.qr_order_id]);
      await db.execute("DELETE FROM qr_order_items WHERE qr_order_id=?", [order.qr_order_id]);
      await db.execute("DELETE FROM qr_orders WHERE qr_order_id=? AND status='PENDING'", [order.qr_order_id]);
    }
  }
  if (tableId) {
    await db.execute("DELETE FROM qr_sessions WHERE table_id=?", [tableId]);
    if (visitId) await db.execute("DELETE FROM table_sessions WHERE session_id=? AND table_id=?", [visitId, tableId]);
    if (codeId) {
      await db.execute(`DELETE a FROM audit_logs a JOIN qr_codes q ON q.qr_code_id=a.entity_id
        WHERE a.entity_type='QR_CODE' AND q.qr_code_id=? AND q.identifier=?`, [codeId, identifier]);
      await db.execute("DELETE FROM qr_table_links WHERE qr_code_id=? AND table_id=?", [codeId, tableId]);
      await db.execute("DELETE FROM qr_codes WHERE qr_code_id=? AND identifier=?", [codeId, identifier]);
    }
    await db.execute("DELETE FROM dining_tables WHERE table_id=? AND table_no=?", [tableId, tag]);
  }
  for (const id of itemIds) await db.execute("DELETE FROM qr_content_items WHERE content_item_id=? AND created_by_staff_id=?", [id, staffId]);
  if (webtoonId && finalBrowser && adminCookie) {
    const current = await call(`/api/admin/webtoons/${webtoonId}`, { cookie: adminCookie });
    expect(current, 200, "read test comic for cleanup");
    assert.equal(current.data.webtoon.slug, tag.toLowerCase().replaceAll("_", "-"));
    expect(await call(`/api/admin/webtoons/${webtoonId}`, { method: "DELETE", cookie: adminCookie, body: { revision: current.data.webtoon.revision } }), 200, "clean test comic and assets");
  } else if (webtoonId) await db.execute("DELETE FROM webtoons WHERE webtoon_id=? AND slug=?", [webtoonId, tag.toLowerCase().replaceAll("_", "-")]);
  if (staffId) {
    const [browserNotices] = await db.execute("SELECT notice_id FROM qr_notices WHERE updated_by_staff_id=? AND translations_json LIKE ?", [staffId, `%${tag} browser%`]);
    for (const row of browserNotices) noticeIds.push(String(row.notice_id));
  }
  for (const id of noticeIds) await db.execute("DELETE FROM qr_notices WHERE notice_id=? AND updated_by_staff_id=?", [id, staffId]);
  if (imageId && adminCookie) await call("/api/admin/qr-notices/images", { method: "DELETE", cookie: adminCookie, body: { assetId: imageId } });
  if (staffId) {
    await db.execute("DELETE FROM staff_sessions WHERE staff_id=?", [staffId]);
    await db.execute("DELETE FROM program_trust_tokens WHERE enrolled_by_staff_id=?", [staffId]);
    await db.execute("DELETE FROM audit_logs WHERE staff_id=?", [staffId]);
    await db.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
    const [[remaining]] = await db.execute("SELECT COUNT(*) n FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]); assert.equal(Number(remaining.n), 0);
  }
  if (baseline) assert.equal(await snapshot(), baseline, "existing TEST notice, content or webtoon rows changed during verification");
  if (testVisitorHash) {
    await db.execute("DELETE FROM qr_visit_sessions WHERE token_hash=? AND NOT EXISTS (SELECT 1 FROM qr_wait_orders WHERE qr_wait_orders.visitor_id=qr_visit_sessions.visitor_id)", [testVisitorHash]);
    const [[remaining]] = await db.execute("SELECT COUNT(*) n FROM qr_visit_sessions WHERE token_hash=?", [testVisitorHash]);
    assert.equal(Number(remaining.n), 0, "only the fixture browser visitor and its analytics are removed");
  }
  await db.end();
  console.log("Synthetic staff, sessions, trust, audit, content and notices cleaned up; existing notice and content hashes preserved");
}
