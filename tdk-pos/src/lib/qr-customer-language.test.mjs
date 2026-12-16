import test from "node:test";
import assert from "node:assert/strict";
import { QR_LOCALE_STORAGE_KEY } from "./qr-menu-cart.ts";
import { QR_CUSTOMER_LANGUAGE_OPTIONS, QR_CUSTOMER_LANGUAGE_STORAGE_KEY, isQrCustomerLanguage, normalizeQrLocale, qrLocaleFromPreferences, resolveQrCustomerLocale } from "./qr-customer-language.ts";

test("customer language choices stay ordered and use the existing locale preference key", () => {
  assert.deepEqual(QR_CUSTOMER_LANGUAGE_OPTIONS.map(option => option.label), ["한국어", "English", "日本語", "简体中文", "繁體中文"]);
  assert.equal(QR_CUSTOMER_LANGUAGE_STORAGE_KEY, QR_LOCALE_STORAGE_KEY);
  assert.deepEqual(QR_CUSTOMER_LANGUAGE_OPTIONS.map(option => option.availability), ["ready", "partial", "partial", "partial", "fallback"]);
});

test("all five customer locales can be selected", () => {
  for (const locale of ["ko", "en", "ja", "zh-CN", "zh-TW"]) assert.equal(isQrCustomerLanguage(locale), true);
  assert.equal(isQrCustomerLanguage("fr"), false);
});

test("browser language tags respect scripts, regions, preference order and fallback", () => {
  for (const [tag, expected] of Object.entries({ "ko-KR":"ko", "en-US":"en", "en-GB":"en", "ja-JP":"ja", "zh-CN":"zh-CN", "zh-SG":"zh-CN", "zh-TW":"zh-TW", "zh-HK":"zh-TW", "zh-MO":"zh-TW", "zh-Hans":"zh-CN", "zh-Hant":"zh-TW", "zh":"zh-CN", "zh-hans-TW":"zh-CN", "ZH-hant-cn":"zh-TW" })) {
    assert.equal(qrLocaleFromPreferences([tag]), expected, tag);
  }
  assert.equal(qrLocaleFromPreferences(["fr-FR", "ja-JP", "en-US"]), "ja");
  assert.equal(qrLocaleFromPreferences(["fr-FR"]), "en");
  assert.equal(qrLocaleFromPreferences([]), "ko");
  assert.equal(qrLocaleFromPreferences([null, "", "not a language"]), "ko");
  assert.equal(normalizeQrLocale("zh_Hant"), "zh-TW");
});

test("saved selection wins and invalid saved data falls back to browser preferences", () => {
  assert.equal(resolveQrCustomerLocale("zh-CN", ["ja-JP"]), "zh-CN");
  assert.equal(resolveQrCustomerLocale("zh-Hant", ["en-US"]), "zh-TW");
  assert.equal(resolveQrCustomerLocale("fr", ["ja-JP"]), "ja");
  assert.equal(resolveQrCustomerLocale(null, []), "ko");
  assert.equal(resolveQrCustomerLocale("garbage!", ["fr-FR"]), "en");
});
