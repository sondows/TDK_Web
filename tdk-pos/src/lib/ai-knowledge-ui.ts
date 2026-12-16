import { FOOD_DETAIL_KEYS, type FoodDetails, type KnowledgeInput, type KnowledgeKind } from "./ai-knowledge-model";

export type KnowledgeEntry = Omit<KnowledgeInput, "enabled"> & { entryId: number; revision: number; enabled: boolean | number;
  createdByStaffId: number; updatedByStaffId: number; localizationSources?: Record<string, { text: string | null; revision: number }> };
export type KnowledgeMenu = { menuId: number; name: string; price: string; categoryName: string | null; isActive: number; isQrVisible: number };
export function knowledgeDraft(kind: KnowledgeKind, entry?: KnowledgeEntry, menu?: KnowledgeMenu): KnowledgeInput {
  if (entry) return { kind:entry.kind, category:entry.category, menuId:entry.menuId, title:entry.title, content:entry.content,
    foodDetails:entry.foodDetails ? { ...entry.foodDetails } : null, enabled:Boolean(entry.enabled), sortOrder:entry.sortOrder };
  const details = { allergyStatus:"UNKNOWN", ...Object.fromEntries(FOOD_DETAIL_KEYS.map(key => [key, ""])) } as FoodDetails;
  const title = kind === "STORE" ? "매장 정보" : kind === "GUIDE" ? "이용 안내" : kind === "FOOD" ? menu?.name ?? "" : "";
  return { kind, category:kind === "STORE" ? "INTRO" : "기타", menuId:menu?.menuId ?? null, title,
    content:"", foodDetails:kind === "FOOD" ? details : null, enabled:false, sortOrder:0 };
}
