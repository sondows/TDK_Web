import assert from "node:assert/strict";
import test from "node:test";
import { normalizePromotionNameTranslations, parsePromotionNameImport, parseStoredPromotionNameTranslations, resolvePromotionName } from "./promotion-name-localization.ts";
import { MENU_TRANSLATION_IMPORT_TEMPLATE } from "./menu-translation-text.ts";

const names = { en: "Buy 2, Get 1 Free", ja: "2個購入で1個無料", "zh-CN": "买二送一", "zh-TW": "買二送一" };

test("four names are imported in the fixed order, including CRLF and whitespace-only separators", () => {
  assert.deepEqual(parsePromotionNameImport(Object.values(names).join("\r\n  \r\n")), { status: "ok", translations: names });
  for (const invalid of ["one\n\ntwo\n\nthree", "one\n\ntwo\n\nthree\n\nfour\n\nfive", "one\n\n\nthree\n\nfour", ""]) {
    assert.equal(parsePromotionNameImport(invalid).status, "invalid-format");
  }
  assert.equal(parsePromotionNameImport("one\nline\n\ntwo\n\nthree\n\nfour").status, "multiline-name");
  assert.equal(parsePromotionNameImport(["x".repeat(151), "two", "three", "four"].join("\n\n")).status, "invalid-name");
  assert.equal(parsePromotionNameImport(MENU_TRANSLATION_IMPORT_TEMPLATE).status, "default-template");
  for (const [index, label] of MENU_TRANSLATION_IMPORT_TEMPLATE.split("\n\n").entries()) {
    const values = Object.values(names);
    values[index] = label;
    assert.equal(parsePromotionNameImport(values.join("\n\n")).status, "default-template");
  }
});

test("metadata is canonical, optional, and validates length, locale and line boundaries", () => {
  assert.deepEqual(normalizePromotionNameTranslations({ "zh-TW": " 中文 ", en: "English", ja: " ", "zh-CN": "" }), { en: "English", "zh-TW": "中文" });
  assert.deepEqual(parseStoredPromotionNameTranslations(null), {});
  assert.deepEqual(parseStoredPromotionNameTranslations(JSON.stringify(names)), names);
  assert.deepEqual(parseStoredPromotionNameTranslations(names), names);
  for (const invalid of [[], { ko: "한국어" }, { fr: "Bonjour" }, { en: 1 }, { en: "x".repeat(151) }, { en: "x\ny" }, { en: "x\u0000y" }]) {
    assert.equal(normalizePromotionNameTranslations(invalid), null);
  }
  assert.equal(parseStoredPromotionNameTranslations("invalid JSON"), null);
});

test("the five locales resolve independently and fall back to the Korean snapshot", () => {
  const item = { name: "2+1 행사", nameTranslations: names };
  assert.equal(resolvePromotionName(item, "ko"), item.name);
  for (const [locale, name] of Object.entries(names)) assert.equal(resolvePromotionName(item, locale), name);
  assert.equal(resolvePromotionName({ name: item.name, nameTranslations: { en: "English" } }, "zh-TW"), item.name);
  assert.equal(resolvePromotionName({ name: item.name }, "en"), item.name);
});
