import assert from "node:assert/strict";
import test from "node:test";
import { MENU_TRANSLATION_TEXT_LIMIT, parseMenuTranslationImport } from "./menu-translation-text.ts";

const translations = ["Black Pork Kimchi Stew", "黒豚キムチチゲ", "黑猪肉泡菜汤", "黑豬肉泡菜鍋"];
const paste = (blocks = translations) => blocks.join("\n\n");

test("splits four translations into the fixed language order", () => {
  assert.deepEqual(parseMenuTranslationImport(paste(), true), { status: "ok", values: translations });
});

test("trims outer whitespace and treats consecutive Windows blank lines as one separator", () => {
  const input = "\r\n " + translations.join("  \r\n \t\r\n\r\n ") + "\r\n\r\n";
  assert.deepEqual(parseMenuTranslationImport(input), { status: "ok", values: translations });
});

test("preserves single newlines and interior whitespace in a description", () => {
  const descriptions = ["First line\n  Second line", ...translations.slice(1)];
  const input = paste(descriptions).replaceAll("\n", "\r\n");
  assert.deepEqual(parseMenuTranslationImport(input), { status: "ok", values: descriptions });
  assert.deepEqual(parseMenuTranslationImport(input, true), { status: "multiline-name" });
});

test("rejects missing, extra, and empty language blocks", () => {
  for (const blocks of [[], translations.slice(0, 3), [...translations, "extra"], ["", ...translations.slice(1)], [translations[0], "  ", ...translations.slice(2)]]) {
    assert.deepEqual(parseMenuTranslationImport(paste(blocks)), { status: "invalid-format" });
  }
  assert.deepEqual(parseMenuTranslationImport(translations.join("\n")), { status: "invalid-format" });
});

test("accepts the storage character limit and rejects oversized blocks without truncation", () => {
  const atLimit = ["가".repeat(MENU_TRANSLATION_TEXT_LIMIT), ...translations.slice(1)];
  assert.deepEqual(parseMenuTranslationImport(paste(atLimit)), { status: "ok", values: atLimit });
  assert.deepEqual(parseMenuTranslationImport(paste([atLimit[0] + "가", ...translations.slice(1)])), { status: "too-long" });
});
