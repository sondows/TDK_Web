import assert from "node:assert/strict";
import test from "node:test";
import { MENU_TRANSLATION_LOCALES, normalizeTranslationSource, parseForeignKoreanPatch, selectMenuDescriptionSource, translationSourceHash, translationState } from "./menu-localization-model.ts";

test("foreign Korean source takes precedence, blank and deletion fall back to customer copy", () => {
  assert.deepEqual(selectMenuDescriptionSource("  한글\r\n둘째 줄  ", "기존 설명"), { text:"한글\n둘째 줄", kind:"FOREIGN_KO" });
  assert.deepEqual(selectMenuDescriptionSource(" \n ", "기존 설명"), { text:"기존 설명", kind:"CUSTOMER_KO" });
  assert.deepEqual(selectMenuDescriptionSource(null, ""), { text:null, kind:"NONE" });
  assert.equal(normalizeTranslationSource("  가\n\n나  "), "가\n\n나");
});

test("omission is distinct from deletion, and invalid input is rejected", () => {
  assert.equal(parseForeignKoreanPatch(undefined), undefined);
  assert.equal(parseForeignKoreanPatch(null), null);
  assert.equal(parseForeignKoreanPatch(" \n"), null);
  assert.equal(parseForeignKoreanPatch("첫 줄\r\n다음 줄"), "첫 줄\n다음 줄");
  assert.throws(() => parseForeignKoreanPatch({}), /INVALID/);
  assert.throws(() => parseForeignKoreanPatch("x".repeat(10001)), /INVALID/);
});

test("translations distinguish missing, unverified, current and stale by content", () => {
  const hash = translationSourceHash("메뉴 설명\r\n두 줄");
  assert.equal(translationState(null, "old", hash), "NO_SOURCE");
  assert.equal(translationState("메뉴 설명", "", null), "UNTRANSLATED");
  assert.equal(translationState("메뉴 설명", "translation", null), "LEGACY_UNVERIFIED");
  assert.equal(translationState("메뉴 설명\n두 줄", "translation", hash), "CURRENT");
  assert.equal(translationState("새 원문", "translation", hash), "STALE");
  assert.notEqual(translationSourceHash("가\n\n나"), translationSourceHash("가\n나"));
  assert.deepEqual(MENU_TRANSLATION_LOCALES, ["en", "ja", "zh-CN", "zh-TW"]);
});

test("unchanged selected source stays current when only customer description changes", () => {
  const selected = selectMenuDescriptionSource("외국인 안내", "기존 설명");
  const storedHash = translationSourceHash(selected.text);
  assert.equal(translationState(selectMenuDescriptionSource("외국인 안내", "바뀐 설명").text, "translation", storedHash), "CURRENT");
  assert.equal(translationState(selectMenuDescriptionSource(null, "바뀐 설명").text, "translation", storedHash), "STALE");
});
