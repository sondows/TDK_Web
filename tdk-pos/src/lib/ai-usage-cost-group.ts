import { parseModelUsd } from "@/lib/ai-model-policy";

/** A database-aggregated group for one model and immutable price version.
 * The query must exclude unknown usage and unsupported extra charges before grouping.
 */
export function calculateUsageGroupCostNumerator(group: {
  inputTokens: string;
  cachedInputTokens: string;
  outputTokens: string;
  inputUsd: string | null;
  cachedInputUsd: string | null;
  outputUsd: string | null;
  chargesVerified: boolean;
}): bigint | null {
  const count = (value: string) => /^(0|[1-9]\d*)$/.test(value) ? BigInt(value) : null;
  const input = count(group.inputTokens), cached = count(group.cachedInputTokens), output = count(group.outputTokens);
  const inputRate = parseModelUsd(group.inputUsd), outputRate = parseModelUsd(group.outputUsd);
  const cachedRate = group.cachedInputUsd === null ? null : parseModelUsd(group.cachedInputUsd);
  if (!group.chargesVerified || input === null || cached === null || output === null || cached > input ||
      inputRate === null || outputRate === null || (group.cachedInputUsd !== null && cachedRate === null) ||
      (cached > BigInt(0) && cachedRate === null)) return null;
  // Cached tokens are included in input; reasoning tokens are included in output.
  return (input - cached) * inputRate + cached * (cachedRate ?? BigInt(0)) + output * outputRate;
}

export function calculateUsageGroupNanoUsd(group: Parameters<typeof calculateUsageGroupCostNumerator>[0]): string | null {
  const numerator = calculateUsageGroupCostNumerator(group);
  return numerator === null ? null : ((numerator + BigInt(999999)) / BigInt(1000000)).toString();
}
