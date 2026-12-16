/** Use only values actually saved with the order; old rows may lack a snapshot. */
export function savedOptionName(saved: unknown): string | null {
  return typeof saved === "string" && saved.length > 0 ? saved : null;
}

/** Server-created snapshot. Kitchen text is never sent to the customer catalog. */
export type OrderOptionSnapshot = {
  version: 1;
  modifierGroupId: number;
  modifierOptionId: number;
  groupName: string;
  minSelect: number;
  maxSelect: number;
  isRequired: boolean;
  optionName: string;
  qrDescription: string;
  kitchenDescription: string;
  priceDelta: string;
  source: "OPTION" | "MENU_ADDON";
  linkedMenuId: number | null;
};

export function parseOrderOptionSnapshot(value: unknown): OrderOptionSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const s = value as Record<string, unknown>;
  if (s.version !== 1 || !Number.isSafeInteger(s.modifierGroupId) || Number(s.modifierGroupId) < 1 ||
      !Number.isSafeInteger(s.modifierOptionId) || Number(s.modifierOptionId) < 1 ||
      typeof s.groupName !== "string" || !s.groupName.trim() || s.groupName.length > 150 ||
      !Number.isInteger(s.minSelect) || Number(s.minSelect) < 0 || Number(s.minSelect) > 100 ||
      !Number.isInteger(s.maxSelect) || Number(s.maxSelect) < Number(s.minSelect) || Number(s.maxSelect) > 100 || typeof s.isRequired !== "boolean" ||
      typeof s.optionName !== "string" || !s.optionName.trim() || s.optionName.length > 200 ||
      typeof s.qrDescription !== "string" || s.qrDescription.length > 300 ||
      typeof s.kitchenDescription !== "string" || s.kitchenDescription.length > 300 ||
      typeof s.priceDelta !== "string" || !/^-?\d{1,12}\.\d{2}$/.test(s.priceDelta) ||
      (s.source !== "OPTION" && s.source !== "MENU_ADDON") ||
      !(s.linkedMenuId === null || Number.isSafeInteger(s.linkedMenuId) && Number(s.linkedMenuId) > 0) ||
      (s.source === "MENU_ADDON" && s.linkedMenuId === null)) return null;
  return s as OrderOptionSnapshot;
}

export function parseStoredOrderOptionSnapshot(value: string | null): OrderOptionSnapshot | null {
  if (value === null) return null;
  try { return parseOrderOptionSnapshot(JSON.parse(value)); } catch { return null; }
}
