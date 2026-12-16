import { FOOD_DETAIL_KEYS, type KnowledgeKind } from "@/lib/ai-knowledge-model";
import { normalizeTranslationSource, parseForeignKoreanPatch, selectMenuDescriptionSource, translationSourceHash, translationState } from "@/lib/menu-localization-model";

export { normalizeTranslationSource, parseForeignKoreanPatch, translationSourceHash, translationState };
export type KnowledgeLocalizationField = "title" | "content" | `food_${typeof FOOD_DETAIL_KEYS[number]}`;
export type KnowledgeLocalizationPatch = Partial<Record<KnowledgeLocalizationField, { text: string | null; revision: number }>>;
export function isKnowledgeLocalizationField(kind: KnowledgeKind, field: string): field is KnowledgeLocalizationField {
  return field === "title" || field === "content" || (kind === "FOOD" && field.startsWith("food_") && (FOOD_DETAIL_KEYS as readonly string[]).includes(field.slice(5)));
}
export function knowledgeFieldSource(entry: { kind: KnowledgeKind; title: string; content: string; foodDetails: string | null }, field: KnowledgeLocalizationField): string | null {
  if (!isKnowledgeLocalizationField(entry.kind, field)) throw new Error("INVALID_KNOWLEDGE_LOCALIZATION_FIELD");
  if (field === "title") return entry.title;
  if (field === "content") return entry.content;
  const details = entry.foodDetails ? JSON.parse(entry.foodDetails) as Record<string, unknown> : {};
  const text = details[field.slice(5)];
  return typeof text === "string" ? text : null;
}
export function selectKnowledgeSource(foreign: string | null | undefined, korean: string | null | undefined) {
  return selectMenuDescriptionSource(foreign, korean);
}
export function parseKnowledgeLocalizationPatch(value: unknown, kind: KnowledgeKind): KnowledgeLocalizationPatch | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_KNOWLEDGE_LOCALIZATION_INPUT");
  const result: KnowledgeLocalizationPatch = {};
  for (const [field, raw] of Object.entries(value)) {
    if (!isKnowledgeLocalizationField(kind, field) || !raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("INVALID_KNOWLEDGE_LOCALIZATION_INPUT");
    const item = raw as Record<string, unknown>;
    if (Object.keys(item).some(key => key !== "text" && key !== "revision") || !Object.hasOwn(item, "text") || !Number.isSafeInteger(item.revision) || Number(item.revision) < 0) throw new Error("INVALID_KNOWLEDGE_LOCALIZATION_INPUT");
    const text = parseForeignKoreanPatch(item.text);
    if (text === undefined) throw new Error("INVALID_KNOWLEDGE_LOCALIZATION_INPUT");
    result[field] = { text, revision: Number(item.revision) };
  }
  return result;
}
