export const OPENAI_INFO_FIELDS = ["loginMethod", "loginId", "organization", "project", "cardIssuer", "cardAlias", "cardLast4", "billingMemo", "keyName"] as const;
export type OpenAiInfoField = typeof OPENAI_INFO_FIELDS[number];
export type OpenAiManagementInfo = Record<OpenAiInfoField, string>;
export const EMPTY_OPENAI_INFO: OpenAiManagementInfo = { loginMethod: "", loginId: "", organization: "", project: "", cardIssuer: "", cardAlias: "", cardLast4: "", billingMemo: "", keyName: "" };

export function normalizeOpenAiInfo(input: unknown): OpenAiManagementInfo | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const source = input as Record<string, unknown>;
  if (Object.keys(source).some(key => !OPENAI_INFO_FIELDS.includes(key as OpenAiInfoField))) return null;
  const info = { ...EMPTY_OPENAI_INFO };
  for (const field of OPENAI_INFO_FIELDS) {
    if (typeof source[field] !== "string") return null;
    const value = (source[field] as string).trim();
    if (value.length > (field === "billingMemo" ? 200 : 100) || /[\u0000-\u001f\u007f]/.test(value) ||
      /sk-(?:proj-)?[a-z0-9_-]{12,}|\bbearer\s+\S+/i.test(value) || /(?:\d[ -]?){12,}/.test(value) ||
      /(?:\bcvv\b|\bcvc\b|\bpassword\b|\bexpiry\b|\bexpiration\b|비밀번호|유효기간)\s*[:=]?\s*\S+/i.test(value)) return null;
    info[field] = value;
  }
  if (!['', 'Google', '이메일', 'Microsoft', 'Apple', '기타'].includes(info.loginMethod)) return null;
  if (info.cardLast4 && !/^\d{4}$/.test(info.cardLast4)) return null;
  return info;
}
