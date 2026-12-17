export const CAPTION_LANGUAGES = ["en", "ja", "zh-CN", "zh-TW"] as const;
export const CAPTION_LANGUAGE_LABELS: Record<(typeof CAPTION_LANGUAGES)[number], string> = {
  en: "영어",
  ja: "일본어",
  "zh-CN": "중국어 간체",
  "zh-TW": "중국어 번체",
};

export type CaptionImportResult<T> = { ok: true; groups: T[] } | { ok: false; message: string };

export function splitCaptionGroups(input: string): string[] {
  const normalized = input.replace(/\r\n?/g, "\n").trim();
  return normalized ? normalized.split(/\n[\t ]*\n(?:[\t ]*\n)*/).map(group => group.trim()) : [];
}

export function parseKoreanCaptions(input: string, expectedScenes: number): CaptionImportResult<string> {
  const groups = splitCaptionGroups(input);
  const expectedGroups = expectedScenes + 1;
  return groups.length === expectedGroups && expectedScenes >= 0 ? { ok: true, groups }
    : { ok: false, message: `타이틀 1개와 장면 자막 ${expectedScenes}개가 필요하지만 문단 ${groups.length}개가 입력되었습니다.` };
}

export function parseForeignCaptions(input: string, expectedScenes: number): CaptionImportResult<Record<typeof CAPTION_LANGUAGES[number], string>> {
  const groups = splitCaptionGroups(input);
  const expectedGroups = expectedScenes + 1;
  if (groups.length !== expectedGroups || expectedScenes < 0) return { ok: false, message: `타이틀 1개와 장면 자막 ${expectedScenes}개가 필요하지만 문단 ${groups.length}개가 입력되었습니다.` };
  const translations: Record<typeof CAPTION_LANGUAGES[number], string>[] = [];
  for (const [index, group] of groups.entries()) {
    const lines = group.split("\n").map(line => line.trim());
    if (lines.length !== 4 || lines.some(line => !line)) return { ok: false, message: `${index === 0 ? "타이틀" : `${index}번째 장면`}은 영어, 일본어, 중국어 간체, 중국어 번체 순서로 4줄을 입력해 주세요.` };
    translations.push({ en: lines[0], ja: lines[1], "zh-CN": lines[2], "zh-TW": lines[3] });
  }
  return { ok: true, groups: translations };
}
