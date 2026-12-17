import test from "node:test";
import assert from "node:assert/strict";
import {
  isQrContentId, mergeQrContentTranslations, normalizeQrContentTranslations,
  parseQrContentArea, parseQrContentTranslations, resolveQrContentText,
} from "./qr-content-model.ts";

test("accepts localized text above the legacy 255 character setting limit", () => {
  const text = "안내".repeat(500);
  const translations = normalizeQrContentTranslations({ ko: text, en: "", "zh-CN": "简体", "zh-TW": "繁體" });
  assert.equal(translations?.ko, text);
  assert.equal(resolveQrContentText(translations, "en"), text);
  assert.equal(resolveQrContentText(translations, "zh-CN"), "简体");
  assert.deepEqual(parseQrContentTranslations(JSON.stringify(translations)), translations);
});

test("requires Korean text and rejects unknown locales, invalid values, and control characters", () => {
  assert.equal(normalizeQrContentTranslations({ en: "English" }), null);
  assert.equal(normalizeQrContentTranslations({ ko: " \n " }), null);
  assert.equal(normalizeQrContentTranslations({ ko: "ok", fr: "no" }), null);
  assert.equal(normalizeQrContentTranslations({ ko: "bad\u0001text" }), null);
  assert.equal(normalizeQrContentTranslations({ ko: "x".repeat(20_001) }), null);
  assert.equal(parseQrContentTranslations("{"), null);
});

test("translation patches preserve omitted languages and distinguish explicit blanks", () => {
  const current = { ko: "한국어", en: "English", ja: "日本語" };
  assert.deepEqual(mergeQrContentTranslations(current, { en: "Updated" }), { ko: "한국어", en: "Updated", ja: "日本語" });
  assert.deepEqual(mergeQrContentTranslations(current, { en: "" }), { ko: "한국어", en: "", ja: "日本語" });
  assert.equal(mergeQrContentTranslations(current, { ko: "" }), null);
});

test("validates independent screen and position areas plus item identifiers", () => {
  assert.deepEqual(parseQrContentArea("order_history", "top"), { screen: "order_history", position: "top" });
  assert.deepEqual(parseQrContentArea("order", "bottom"), { screen: "order", position: "bottom" });
  assert.equal(parseQrContentArea("order_history", "center"), null);
  assert.equal(isQrContentId("12"), true);
  assert.equal(isQrContentId("0"), false);
  assert.equal(isQrContentId(12), false);
});
