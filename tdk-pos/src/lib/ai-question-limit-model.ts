export type AiQuestionLimits = { revision: number; daily: number | null; session: number | null };
export const initialQuestionLimits: AiQuestionLimits = { revision: 0, daily: null, session: null };

export function validQuestionLimit(value: unknown): value is number | null {
  return value === null || typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}

export function decodeQuestionLimits(raw: string | undefined): AiQuestionLimits {
  if (raw === undefined) return { ...initialQuestionLimits };
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    const data = value as Record<string, unknown>;
    if (Object.keys(data).sort().join(",") !== "daily,revision,session" || !Number.isSafeInteger(data.revision) || Number(data.revision) < 0 ||
        !validQuestionLimit(data.daily) || !validQuestionLimit(data.session)) throw new Error();
    return { revision: Number(data.revision), daily: data.daily, session: data.session };
  } catch { throw new Error("QUESTION_LIMIT_CORRUPT"); }
}
