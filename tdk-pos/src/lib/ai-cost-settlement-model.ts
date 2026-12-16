import { parseModelUsd } from "@/lib/ai-model-policy";

/** A calculation only; the caller must use an immutable, approved price snapshot. */
export function actualCostNanoUsd(input: {
  priceVersion: number;
  inputUsd: string;
  cachedInputUsd: string | null;
  outputUsd: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number | null;
  totalTokens: number | null;
  additionalChargesExcluded: boolean;
}): string {
  const validCount = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 4294967295;
  const inputRate = parseModelUsd(input.inputUsd);
  const outputRate = parseModelUsd(input.outputUsd);
  const cachedRate = input.cachedInputUsd === null ? null : parseModelUsd(input.cachedInputUsd);
  if (!Number.isSafeInteger(input.priceVersion) || input.priceVersion <= 0 || inputRate === null || outputRate === null ||
      !validCount(input.inputTokens) || !validCount(input.cachedInputTokens) || !validCount(input.outputTokens) ||
      (input.reasoningTokens !== null && !validCount(input.reasoningTokens)) ||
      (input.totalTokens !== null && !validCount(input.totalTokens)) || input.cachedInputTokens > input.inputTokens ||
      (input.reasoningTokens !== null && input.reasoningTokens > input.outputTokens) ||
      (input.totalTokens !== null && input.totalTokens !== input.inputTokens + input.outputTokens) ||
      (input.cachedInputUsd !== null && cachedRate === null) || (input.cachedInputTokens > 0 && cachedRate === null) ||
      input.additionalChargesExcluded !== true) {
    throw new Error("COST_UNVERIFIABLE");
  }
  // Cached input is part of input, and reasoning is already part of output.
  const numerator = inputRate * BigInt(input.inputTokens - input.cachedInputTokens) +
    (cachedRate ?? BigInt(0)) * BigInt(input.cachedInputTokens) + outputRate * BigInt(input.outputTokens);
  const nanoUsd = (numerator + BigInt(999999)) / BigInt(1000000);
  if (nanoUsd >= BigInt(10) ** BigInt(30)) throw new Error("COST_OVERFLOW");
  return nanoUsd.toString();
}
