import assert from "node:assert/strict";
import test from "node:test";
import { MENU_TRANSLATION_IMPORT_TEMPLATE, MENU_TRANSLATION_TEXT_LIMIT, parseMenuTranslationImport } from "./menu-translation-text.ts";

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

test("the editable import template has the required four labels and blank lines", () => {
  assert.equal(MENU_TRANSLATION_IMPORT_TEMPLATE, "영어\n\n일어\n\n중국어간체\n\n중국어번체");
  const options = { rejectDefaultLabels: true };
  assert.deepEqual(parseMenuTranslationImport(MENU_TRANSLATION_IMPORT_TEMPLATE, true, options), { status: "default-template" });
  const labels = MENU_TRANSLATION_IMPORT_TEMPLATE.split("\n\n");
  for (let index = 0; index < labels.length; index++) {
    const partiallyFilled = [...translations];
    partiallyFilled[index] = `  ${labels[index]}  `;
    assert.deepEqual(parseMenuTranslationImport(paste(partiallyFilled), false, options), { status: "default-template" });
  }
  assert.deepEqual(parseMenuTranslationImport(paste(translations), true, options), { status: "ok", values: translations });
  // Other callers retain the original parser contract.
  assert.deepEqual(parseMenuTranslationImport(MENU_TRANSLATION_IMPORT_TEMPLATE), { status: "ok", values: labels });
});
