import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const { pool } = await import("../src/db/index.ts");
const tag = `w2c-${randomUUID().slice(0, 8)}`;
const ids = [];
try {
  const [[identity]] = await pool.query("SELECT DATABASE() AS name"); assert.equal(identity.name, "TDK_POS_TEST");
  const source = `${tag}-ko`;
  const sceneId = randomUUID(), assetId = randomUUID();
  const caption = "한국어 자막";
  const captionHash = createHash("sha256").update(caption).digest("hex");
  const geometry = { x: 10, y: 20, width: 60, height: 30, fontSize: 4, bold: false, color: "#000000" };
  const content = JSON.stringify([{ id: sceneId, assetId, captionKo: caption, captionBox: geometry, overlays: [] }]);
  const sourceHash = createHash("sha256").update(source).digest("hex");
  const translations = JSON.stringify({ title: { en: { text: `${tag}-en`, sourceHash }, ja: { text: `${tag}-ja`, sourceHash }, "zh-CN": { text: `${tag}-cn`, sourceHash }, "zh-TW": { text: `${tag}-tw`, sourceHash: "0".repeat(64) } }, captions: { [sceneId]: { en: { text: "English caption", sourceHash: captionHash }, ja: { text: "日本語", sourceHash: captionHash }, "zh-CN": { text: "简体", sourceHash: captionHash }, "zh-TW": { text: "繁體", sourceHash: captionHash } } } });
  for (const [suffix, qr, external, order, gap] of [["first", 1, 0, 900001, 25], ["second", 1, 1, 900002, 0], ["external", 0, 1, 900003, 0], ["hidden", 0, 0, 900004, 0]]) {
    const [row] = await pool.execute("INSERT INTO webtoons (slug,title_ko,content_json,translations_json,qr_enabled,public_enabled,sort_order,scene_gap_px) VALUES (?,?, ?, ?, ?, ?, ?, ?)", [`${tag}-${suffix}`, source, content, translations, qr, external, order, gap]);
    ids.push(Number(row.insertId));
  }
  const { listQrWebtoons, listPublicWebtoons, getQrWebtoon } = await import("../src/lib/webtoons.ts");
  for (const [locale, expected, captionText] of [["ko", source, caption], ["en", `${tag}-en`, "English caption"], ["ja", `${tag}-ja`, "日本語"], ["zh-CN", `${tag}-cn`, "简体"], ["zh-TW", source, "繁體"]]) {
    const data = await listQrWebtoons(locale);
    const fixtures = data.webtoons.filter(item => ids.includes(Number(item.id)));
    assert.deepEqual(fixtures.map(item => Number(item.id)), ids.slice(0, 2));
    assert.ok(fixtures.every(item => item.title === expected));
    assert.ok([1, 2].includes(data.settings.columns));
    const reader = await getQrWebtoon(ids[0], locale);
    assert.equal(reader.panels[0].caption, captionText);
    assert.deepEqual(reader.panels[0].captionBox, geometry);
    assert.equal(reader.sceneGapPx, 25);
  }
  const missing = JSON.parse(translations); delete missing.captions[sceneId]["zh-TW"];
  await pool.execute("UPDATE webtoons SET translations_json=? WHERE webtoon_id=? AND slug=?", [JSON.stringify(missing), ids[1], `${tag}-second`]);
  assert.equal((await getQrWebtoon(ids[1], "zh-TW")).panels[0].caption, caption);
  const external = (await listPublicWebtoons("ko")).webtoons.filter(item => ids.includes(Number(item.id)));
  assert.deepEqual(external.map(item => Number(item.id)), [ids[1], ids[2]]);
  console.log("TEST DB: QR/public flags independent, order, five locales and Korean fallback passed.");
} finally {
  for (const id of ids) await pool.execute("DELETE FROM webtoons WHERE webtoon_id=? AND slug LIKE ?", [id, `${tag}-%`]);
  await pool.end();
}
