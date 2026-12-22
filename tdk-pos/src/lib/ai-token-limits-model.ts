export const DEFAULT_AI_INPUT_TOKENS = 10000;
export const DEFAULT_AI_OUTPUT_TOKENS = 1000;

/** Defaults only when a value is absent; this does not count tokens or establish model support. */
export function resolveAiTokenLimits(input: { maxInputTokens?: unknown; maxOutputTokens?: unknown }) {
  const check = (value: unknown, fallback: number) => {
    if (value === undefined) return fallback;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > 1000000) throw new Error("INVALID_TOKEN_LIMIT");
    return value;
  };
  return { maxInputTokens: check(input.maxInputTokens, DEFAULT_AI_INPUT_TOKENS), maxOutputTokens: check(input.maxOutputTokens, DEFAULT_AI_OUTPUT_TOKENS) };
}
