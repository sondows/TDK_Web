export const KNOWLEDGE_KINDS = ["STORE", "FOOD", "GUIDE", "FAQ"] as const;
export const STORE_CATEGORIES = ["INTRO", "PARKING", "TAKEOUT", "DINE_IN", "PAYMENT", "POLICY", "OTHER"] as const;
export const FOOD_DETAIL_KEYS = ["features", "taste", "spiciness", "ingredients", "composition", "recommendedFor", "pairings", "serving", "allergyNotes", "other"] as const;
export type KnowledgeKind = typeof KNOWLEDGE_KINDS[number];
export type FoodDetails = { allergyStatus: "UNKNOWN" | "CONFIRMED" } & Record<typeof FOOD_DETAIL_KEYS[number], string>;
export type KnowledgeInput = { kind: KnowledgeKind; category: string; menuId: number | null; title: string; content: string;
  foodDetails: FoodDetails | null; enabled: boolean; sortOrder: number };

const cleanText = (value: unknown, max: number, required = false): value is string =>
  typeof value === "string" && value.length <= max && (!required || value.trim().length > 0) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
const positiveId = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;

export function parseKnowledgeInput(value: unknown): KnowledgeInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const allowed = ["kind", "category", "menuId", "title", "content", "foodDetails", "enabled", "sortOrder"];
  if (Object.keys(input).some(key => !allowed.includes(key)) || !KNOWLEDGE_KINDS.includes(input.kind as KnowledgeKind) ||
      !cleanText(input.category, 60, true) || !cleanText(input.title, 200, true) || !cleanText(input.content, 10000) ||
      typeof input.enabled !== "boolean" || !Number.isSafeInteger(input.sortOrder) || Math.abs(Number(input.sortOrder)) > 1000000 ||
      !(input.menuId === null || positiveId(input.menuId))) return null;
  const kind = input.kind as KnowledgeKind;
  if ((kind === "FOOD" && !positiveId(input.menuId)) || ((kind === "STORE" || kind === "GUIDE") && input.menuId !== null) ||
      (kind === "STORE" && !STORE_CATEGORIES.includes(input.category as typeof STORE_CATEGORIES[number])) ||
      (kind !== "FOOD" && !input.content.trim())) return null;
  let foodDetails: FoodDetails | null = null;
  if (kind === "FOOD") {
    if (!input.foodDetails || typeof input.foodDetails !== "object" || Array.isArray(input.foodDetails)) return null;
    const details = input.foodDetails as Record<string, unknown>;
    if (Object.keys(details).some(key => key !== "allergyStatus" && !(FOOD_DETAIL_KEYS as readonly string[]).includes(key)) ||
        !["UNKNOWN", "CONFIRMED"].includes(String(details.allergyStatus)) ||
        FOOD_DETAIL_KEYS.some(key => details[key] !== undefined && !cleanText(details[key], 1000))) return null;
    if (details.allergyStatus === "UNKNOWN" && String(details.allergyNotes ?? "").trim()) return null;
    if (details.allergyStatus === "CONFIRMED" && !String(details.allergyNotes ?? "").trim()) return null;
    foodDetails = { allergyStatus: details.allergyStatus as FoodDetails["allergyStatus"],
      ...Object.fromEntries(FOOD_DETAIL_KEYS.map(key => [key, details[key] ?? ""])) } as FoodDetails;
  } else if (input.foodDetails !== null) return null;
  return { kind, category: input.category.trim(), menuId: input.menuId as number | null, title: input.title.trim(),
    content: input.content.trim(), foodDetails, enabled: input.enabled, sortOrder: Number(input.sortOrder) };
}
