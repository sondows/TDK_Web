import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Only TDK_POS_TEST is permitted");
const options = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 };
const direct = await mysql.createConnection(options);
const { pool } = await import("../src/db/index.ts");
const run = randomUUID().replaceAll("-", "").slice(0, 10);
const slug = `qr-content-service-${run}`;
const insertedItemIds = [];
let webtoonId;
let noticeId;
const onlySyntheticItems = items => items.filter(item => insertedItemIds.includes(Number(item.id)));
try {
  const [[identity]] = await direct.query("SELECT DATABASE() AS name"); assert.equal(identity.name, "TDK_POS_TEST");
  const title = `제목-${run}`;
  const sourceHash = createHash("sha256").update(title).digest("hex");
  const translations = Object.fromEntries([["en", "English"], ["ja", "日本語"], ["zh-CN", "简体"], ["zh-TW", "繁體"]]
    .map(([locale, text]) => [locale, { text, sourceHash }]));
  const thumbnailId = randomUUID();
  const [created] = await direct.execute(
    "INSERT INTO webtoons (slug,title_ko,thumbnail_asset_id,content_json,translations_json,qr_enabled,public_enabled) VALUES (?,?,?,?,?,1,0)",
    [slug, title, thumbnailId, JSON.stringify([{ id: randomUUID(), assetId: randomUUID(), overlays: [] }]), JSON.stringify({ title: translations })],
  );
  webtoonId = Number(created.insertId);
  const [disabled] = await direct.execute(
    "INSERT INTO webtoons (slug,title_ko,content_json,translations_json,qr_enabled,public_enabled) VALUES (?,?, '[]','{}',0,1)",
    [`qr-content-disabled-${run}`, `Disabled-${run}`],
  );
  const disabledId = Number(disabled.insertId);
  const addText = async (screen, position, textJson, isActive = 1) => {
    const [result] = await direct.execute(
      "INSERT INTO qr_content_items (screen_code,position_code,content_type,translations_json,is_active,sort_order) VALUES (?,?, 'text',?,?,0)",
      [screen, position, JSON.stringify(textJson), isActive],
    );
    insertedItemIds.push(Number(result.insertId));
  };
  const addLink = async (screen, position, target) => {
    const [result] = await direct.execute(
      "INSERT INTO qr_content_items (screen_code,position_code,content_type,webtoon_id,is_active,sort_order) VALUES (?,?,'webtoon',?,1,0)",
      [screen, position, target],
    );
    insertedItemIds.push(Number(result.insertId));
  };
  await addText("order_history", "top", { ko: `한국어-${run}`, en: `English-${run}`, ja: `日本語-${run}`, "zh-CN": `简体-${run}`, "zh-TW": `繁體-${run}` });
  await addText("order_history", "top", { ko: `OFF-${run}` }, 0);
  await addText("order", "top", { ko: `주문-${run}`, en: `Order-${run}`, ja: `注文-${run}`, "zh-CN": `订单-${run}`, "zh-TW": `訂單-${run}` });
  await addLink("order", "top", webtoonId);
  await addLink("order_history", "bottom", webtoonId);
  await addLink("order", "top", disabledId);
  await addLink("order", "bottom", webtoonId);

  const { listCustomerQrContent, listQrContentWebtoonChoices } = await import("../src/lib/qr-content.ts");
  for (const [locale, expected] of [["ko", `한국어-${run}`], ["en", `English-${run}`], ["ja", `日本語-${run}`], ["zh-CN", `简体-${run}`], ["zh-TW", `繁體-${run}`]]) {
    const items = onlySyntheticItems(await listCustomerQrContent("order_history", "top", locale));
    assert.equal(items.length, 1, "OFF notices must be absent from the customer query");
    assert.equal(items[0].text, expected);
  }
  for (const [locale, expectedText, expectedTitle] of [["ko", `주문-${run}`, title], ["en", `Order-${run}`, "English"], ["ja", `注文-${run}`, "日本語"], ["zh-CN", `订单-${run}`, "简体"], ["zh-TW", `訂單-${run}`, "繁體"]]) {
    const items = onlySyntheticItems(await listCustomerQrContent("order", "top", locale));
    assert.equal(items.length, 2, "order top must include only active text and QR-enabled webtoon links");
    assert.equal(items[0].text, expectedText);
    assert.equal(items[1].title, expectedTitle);
  }
  const [historyWebtoon] = onlySyntheticItems(await listCustomerQrContent("order_history", "bottom", "en"));
  assert.equal(historyWebtoon.title, "English");
  assert.equal(historyWebtoon.thumbnailUrl, `/api/webtoons/images/${thumbnailId}`);
  assert.equal(onlySyntheticItems(await listCustomerQrContent("order", "top", "ko")).some(item => item.webtoonId === String(disabledId)), false,
    "QR OFF webtoons must be excluded even if externally public");
  const [orderWebtoon] = onlySyntheticItems(await listCustomerQrContent("order", "bottom", "zh-TW"));
  assert.equal(orderWebtoon.title, "繁體");
  const [fallback] = onlySyntheticItems(await listCustomerQrContent("order_history", "bottom", "ko"));
  assert.equal(fallback.title, title);
  const choices = await listQrContentWebtoonChoices();
  const choice = choices.find(value => value.id === String(webtoonId));
  assert.deepEqual(choice.titles, { ko: title, en: "English", ja: "日本語", "zh-CN": "简体", "zh-TW": "繁體" });
  assert.equal(choice.qrEnabled, true); assert.equal(choice.publicEnabled, false);
  assert.equal(choice.customerEligible, true);
  assert.equal(choices.find(value => value.id === String(disabledId)).customerEligible, false);
  const blockId = randomUUID();
  const noticeJson = { ko: { title: `안내-${run}`, blocks: [{ id: blockId, type: "text", text: "원문", style: "heading", bold: true, highlight: false }], manualTranslations: { en: { [blockId]: { text: "English notice", source: "원문" } } } } };
  const [createdNotice] = await direct.execute("INSERT INTO qr_notices (translations_json,is_active,sort_order) VALUES (?,0,0)", [JSON.stringify(noticeJson)]);
  noticeId = Number(createdNotice.insertId);
  const [noticeLink] = await direct.execute("INSERT INTO qr_content_items (screen_code,position_code,content_type,notice_id,is_active,sort_order) VALUES ('order_history','top','notice',?,1,2)", [noticeId]);
  insertedItemIds.push(Number(noticeLink.insertId));
  const linked = onlySyntheticItems(await listCustomerQrContent("order_history", "top", "en")).find(item => item.type === "notice");
  assert.equal(linked.blocks[0].text, "English notice");
  assert.equal(linked.blocks[0].bold, true);
  assert.equal(onlySyntheticItems(await listCustomerQrContent("order_history", "top", "ja")).find(item => item.type === "notice").blocks[0].text, "원문");
  await direct.execute("UPDATE qr_content_items SET is_active=0 WHERE content_item_id=?", [noticeLink.insertId]);
  assert.equal(onlySyntheticItems(await listCustomerQrContent("order_history", "top", "en")).some(item => item.type === "notice"), false);
  console.log("QR content customer integration passed: order and history areas, all five locales, OFF filtering, QR/public independence, and live webtoon data.");
} finally {
  if (insertedItemIds.length) await direct.execute(`DELETE FROM qr_content_items WHERE content_item_id IN (${insertedItemIds.map(() => "?").join(",")})`, insertedItemIds);
  if (noticeId) await direct.execute("DELETE FROM qr_notices WHERE notice_id=?", [noticeId]);
  await direct.execute("DELETE FROM webtoons WHERE slug IN (?,?)", [slug, `qr-content-disabled-${run}`]);
  const [[leftovers]] = await direct.execute(
    "SELECT (SELECT COUNT(*) FROM qr_content_items i LEFT JOIN webtoons w ON w.webtoon_id=i.webtoon_id WHERE i.translations_json LIKE ? OR w.slug IN (?,?)) AS items, (SELECT COUNT(*) FROM webtoons WHERE slug IN (?,?)) AS webtoons",
    [`%${run}%`, slug, `qr-content-disabled-${run}`, slug, `qr-content-disabled-${run}`],
  );
  assert.equal(Number(leftovers.items), 0, "all synthetic QR content rows must be removed");
  assert.equal(Number(leftovers.webtoons), 0, "all synthetic webtoons must be removed");
  await pool.end();
  await direct.end();
}
