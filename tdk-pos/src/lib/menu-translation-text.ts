export const MENU_TRANSLATION_TEXT_LIMIT = 10_000;
const MENU_TRANSLATION_STORAGE_LIMIT = 60_000;

export function isMenuTranslationLengthAllowed(text: string, displayText = text): boolean {
  return displayText.length <= MENU_TRANSLATION_TEXT_LIMIT &&
    new TextEncoder().encode(text).length <= MENU_TRANSLATION_STORAGE_LIMIT;
}

type ImportResult = { status: "ok"; values: [string, string, string, string] }
  | { status: "invalid-format" | "too-long" | "multiline-name" };

/** A blank line ends a language block. Single newlines stay inside the block. */
export function parseMenuTranslationImport(input: string, singleLine = false): ImportResult {
  const blocks = input.replace(/\r\n?/g, "\n").trim().split(/\n(?:[^\S\n]*\n)+/).map(block => block.trim());
  if (blocks.length !== 4 || blocks.some(block => !block)) return { status: "invalid-format" };
  if (singleLine && blocks.some(block => block.includes("\n"))) return { status: "multiline-name" };
  if (blocks.some(block => !isMenuTranslationLengthAllowed(block))) return { status: "too-long" };
  const [english, japanese, simplifiedChinese, traditionalChinese] = blocks;
  return { status: "ok", values: [english, japanese, simplifiedChinese, traditionalChinese] };
}
