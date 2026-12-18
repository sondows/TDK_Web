import assert from "node:assert/strict";
import test from "node:test";
import { qrTranslatedSnapshot, qrTranslatedText } from "./qr-menu-translations.ts";

const translations = { "M:1:name": { en: "Stew", ja: "鍋", "zh-CN": "锅", "zh-TW": "鍋物" }, "M:1:origin": { en: "Pork: Korea\nCabbage: Korea" } };
test("five languages remain independent and Korean always uses the customer original", () => {
  assert.equal(qrTranslatedText(translations, "ko", "M:1:name", "찌개"), "찌개");
  assert.equal(qrTranslatedText(translations, "en", "M:1:name", "찌개"), "Stew");
  assert.equal(qrTranslatedText(translations, "ja", "M:1:name", "찌개"), "鍋");
  assert.equal(qrTranslatedText(translations, "zh-CN", "M:1:name", "찌개"), "锅");
  assert.equal(qrTranslatedText(translations, "zh-TW", "M:1:name", "찌개"), "鍋物");
  assert.equal(qrTranslatedText(translations, "zh-TW", "M:1:origin", "돼지: 국내산"), "돼지: 국내산");
  assert.equal(qrTranslatedText(translations, "en", "M:1:origin", "돼지: 국내산"), "Pork: Korea\nCabbage: Korea");
});
test("order snapshots only use translations when the current item still matches", () => {
  assert.equal(qrTranslatedSnapshot(translations, "en", "M:1:name", "찌개", "찌개"), "Stew");
  assert.equal(qrTranslatedSnapshot(translations, "en", "M:1:name", "옛 찌개", "찌개"), "옛 찌개");
  assert.equal(qrTranslatedSnapshot(translations, "en", "M:1:name", "옛 찌개", undefined), "옛 찌개");
});

test("category name translations use their own ID and fall back independently across languages", () => {
  const catalog = { ...translations, "C:1:name": { en: "Kimchi stews\nHouse favourites", "zh-CN": "泡菜汤" }, "C:2:name": { en: "Side dishes" } };
  assert.equal(qrTranslatedText(catalog, "en", "C:1:name", "찌개류"), "Kimchi stews\nHouse favourites");
  assert.equal(qrTranslatedText(catalog, "en", "C:2:name", "곁들임"), "Side dishes");
  assert.equal(qrTranslatedText(catalog, "zh-CN", "C:1:name", "찌개류"), "泡菜汤");
  for (const locale of ["ko", "ja", "zh-TW"]) {
    assert.equal(qrTranslatedText(catalog, locale, "C:1:name", "찌개류"), "찌개류");
  }
});
