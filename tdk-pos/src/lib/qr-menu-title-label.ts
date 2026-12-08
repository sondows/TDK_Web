export const QR_MENU_TITLE_COLORS = [
  { name: "빨강", value: "#D32F2F" }, { name: "주황", value: "#C26A16" },
  { name: "초록", value: "#237B45" }, { name: "파랑", value: "#2563EB" },
  { name: "보라", value: "#9333EA" }, { name: "회색", value: "#64748B" },
  { name: "검정", value: "#222222" },
] as const;

export const QR_MENU_TITLE_DEFAULT_COLOR = "#D32F2F";
export type QrMenuTitleLabel = { enabled: boolean; text: string; color: string };

export function parseQrMenuTitleLabelPatch(value: unknown): Partial<QrMenuTitleLabel> | null | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !["enabled", "text", "color"].includes(key))) return null;
  const out: Partial<QrMenuTitleLabel> = {};
  if ("enabled" in input) {
    if (typeof input.enabled !== "boolean") return null;
    out.enabled = input.enabled;
  }
  if ("text" in input) {
    if (typeof input.text !== "string" || /[\u0000-\u001f\u007f-\u009f]/u.test(input.text)) return null;
    out.text = input.text.trim();
    if ([...out.text].length > 30) return null;
  }
  if ("color" in input) {
    if (typeof input.color !== "string" || !QR_MENU_TITLE_COLORS.some(color => color.value === input.color)) return null;
    out.color = input.color;
  }
  return out;
}

/** Undefined means an older caller omitted the setting; null means invalid. */
export function parseQrMenuTitleLabel(value: unknown): QrMenuTitleLabel | null | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (typeof input.enabled !== "boolean" || typeof input.text !== "string" || typeof input.color !== "string") return null;
  if (/[\u0000-\u001f\u007f-\u009f]/u.test(input.text)) return null;
  const text = input.text.trim();
  if ([...text].length > 30 || !QR_MENU_TITLE_COLORS.some(color => color.value === input.color)) return null;
  return { enabled: input.enabled, text, color: input.color };
}
