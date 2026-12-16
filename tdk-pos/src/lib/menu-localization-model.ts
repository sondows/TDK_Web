import { createHash } from "node:crypto";

export const MENU_TRANSLATION_LOCALES = ["en", "ja", "zh-CN", "zh-TW"] as const;
export type MenuTranslationLocale = typeof MENU_TRANSLATION_LOCALES[number];
export type TranslationSourceKind = "FOREIGN_KO" | "CUSTOMER_KO" | "FIELD_KO" | "NONE";
export type TranslationState = "NO_SOURCE" | "UNTRANSLATED" | "CURRENT" | "STALE" | "LEGACY_UNVERIFIED";

/** Normalize line endings only; retain meaningful paragraphs and interior whitespace. */
export function normalizeTranslationSource(value: string | null | undefined): string | null {
  if (value == null) return null;
  const normalized = value.replace(/\r\n?/g, "\n").trim();
  return normalized || null;
}

export function selectMenuDescriptionSource(foreignKorean: string | null | undefined, customerKorean: string | null | undefined): { text: string | null; kind: TranslationSourceKind } {
  const foreign = normalizeTranslationSource(foreignKorean);
  if (foreign !== null) return { text: foreign, kind: "FOREIGN_KO" };
  const customer = normalizeTranslationSource(customerKorean);
  return customer !== null ? { text: customer, kind: "CUSTOMER_KO" } : { text: null, kind: "NONE" };
}

export function translationSourceHash(source: string | null | undefined): string | null {
  const text = normalizeTranslationSource(source);
  return text === null ? null : createHash("sha256").update(text, "utf8").digest("hex");
}

export function translationState(source: string | null | undefined, translation: string | null | undefined, savedHash: string | null | undefined): TranslationState {
  const currentHash = translationSourceHash(source);
  if (currentHash === null) return "NO_SOURCE";
  if (!translation?.trim()) return "UNTRANSLATED";
  if (!savedHash || !/^[a-f0-9]{64}$/.test(savedHash)) return "LEGACY_UNVERIFIED";
  return savedHash === currentHash ? "CURRENT" : "STALE";
}

/** Undefined means preserve the stored value; null or whitespace explicitly clears it. */
export function parseForeignKoreanPatch(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string" || value.length > 10000 || new TextEncoder().encode(value).length > 60000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) throw new Error("INVALID_TRANSLATION_SOURCE");
  return normalizeTranslationSource(value);
}
