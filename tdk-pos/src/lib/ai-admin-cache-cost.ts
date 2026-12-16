import { parseModelUsd } from "@/lib/ai-model-policy";

// Explicitly confirmed model profiles only. Unit is USD per million tokens;
// rational multipliers preserve precision before the final nanodollar rounding.
const supportedModels = new Set(["gpt-6-luna", "gpt-5.6-luna"]);
export const adminCacheWriteEvidenceRequired = (modelId: string) => supportedModels.has(modelId);
const validCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 4294967295;
const rate = (value: string) => { const result = parseModelUsd(value); if (result === null) throw new Error("COST_UNVERIFIABLE"); return result; };
/** Approved write price can have eleven fractional digits (1.25 × a 9-digit price). */
export function parseCacheWriteUsd(value: unknown): bigint | null {
  if (typeof value !== "string" || !/^(?:0|[1-9]\d{0,10})(?:\.\d{1,11})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100000000000) + BigInt(fraction.padEnd(11, "0"));
}
function approvedRate(value: unknown): bigint { const result = parseCacheWriteUsd(value); if (result === null) throw new Error("COST_UNVERIFIABLE"); return result; }
function finishApproved(numerator: bigint): string {
  // price in 1e-11 USD / 1M tokens => nanodollars, rounded up.
  const cost = (numerator + BigInt(99999999)) / BigInt(100000000);
  if (cost >= BigInt(10) ** BigInt(30)) throw new Error("COST_OVERFLOW");
  return cost.toString();
}
export function maximumApprovedCacheCost(input: { inputUsd: string; cachedInputUsd: string; cacheWrite30mUsd: string; outputUsd: string; inputTokens: number; outputTokens: number; condition: string }): string {
  if (input.condition !== "STANDARD_30M" || !validCount(input.inputTokens) || input.inputTokens < 1 || !validCount(input.outputTokens) || input.outputTokens < 1) throw new Error("COST_UNVERIFIABLE");
  const rates = [approvedRate(input.inputUsd), approvedRate(input.cachedInputUsd), approvedRate(input.cacheWrite30mUsd)];
  const highest = rates.reduce((a, b) => a > b ? a : b);
  return finishApproved(highest * BigInt(input.inputTokens) + approvedRate(input.outputUsd) * BigInt(input.outputTokens));
}
export function actualApprovedCacheCost(input: { inputUsd: string; cachedInputUsd: string; cacheWrite30mUsd: string; outputUsd: string; condition: string; inputTokens: number; cachedTokens: number; write30mTokens: number; write12hTokens: number; outputTokens: number; reasoningTokens: number | null; totalTokens: number | null }): string {
  if (input.condition !== "STANDARD_30M" || ![input.inputTokens, input.cachedTokens, input.write30mTokens, input.write12hTokens, input.outputTokens].every(validCount) || input.write12hTokens !== 0 ||
      (input.reasoningTokens !== null && (!validCount(input.reasoningTokens) || input.reasoningTokens > input.outputTokens)) ||
      (input.totalTokens !== null && (!validCount(input.totalTokens) || input.totalTokens !== input.inputTokens + input.outputTokens)) ||
      input.cachedTokens + input.write30mTokens > input.inputTokens) throw new Error("COST_UNVERIFIABLE");
  const ordinary = input.inputTokens - input.cachedTokens - input.write30mTokens;
  return finishApproved(approvedRate(input.inputUsd) * BigInt(ordinary) + approvedRate(input.cachedInputUsd) * BigInt(input.cachedTokens) +
    approvedRate(input.cacheWrite30mUsd) * BigInt(input.write30mTokens) + approvedRate(input.outputUsd) * BigInt(input.outputTokens));
}
const finish = (numerator: bigint) => {
  // numerator uses fourths of a nanodollar-per-million-token.
  const cost = (numerator + BigInt(3999999)) / BigInt(4000000);
  if (cost >= BigInt(10) ** BigInt(30)) throw new Error("COST_OVERFLOW");
  return cost.toString();
};

/** For the explicit default 30-minute cache profile only. */
export function adminMaximumCacheCost(input: { modelId: string; inputUsd: string; cachedInputUsd: string; outputUsd: string; inputTokens: number; outputTokens: number; cacheTtl: "30m" }): string {
  if (!supportedModels.has(input.modelId) || input.cacheTtl !== "30m" || !validCount(input.inputTokens) || input.inputTokens < 1 || !validCount(input.outputTokens) || input.outputTokens < 1) throw new Error("COST_UNVERIFIABLE");
  const writeRate = rate(input.inputUsd) * BigInt(5), readRate = rate(input.cachedInputUsd) * BigInt(4);
  const highestInputRate = writeRate > readRate ? writeRate : readRate;
  return finish(highestInputRate * BigInt(input.inputTokens) + rate(input.outputUsd) * BigInt(input.outputTokens) * BigInt(4));
}

/** Split input into disjoint ordinary, cache-read, 30m-write and 12h-write tokens. */
export function adminActualCacheCost(input: { modelId: string; inputUsd: string; cachedInputUsd: string; outputUsd: string; inputTokens: number; cachedTokens: number; write30mTokens: number; write12hTokens: number; outputTokens: number; reasoningTokens: number | null }): string {
  const counts = [input.inputTokens, input.cachedTokens, input.write30mTokens, input.write12hTokens, input.outputTokens];
  if (!supportedModels.has(input.modelId) || counts.some(value => !validCount(value)) ||
      (input.reasoningTokens !== null && (!validCount(input.reasoningTokens) || input.reasoningTokens > input.outputTokens)) ||
      input.cachedTokens + input.write30mTokens + input.write12hTokens > input.inputTokens) throw new Error("COST_UNVERIFIABLE");
  const ordinary = input.inputTokens - input.cachedTokens - input.write30mTokens - input.write12hTokens;
  return finish(rate(input.inputUsd) * (BigInt(ordinary) * BigInt(4) + BigInt(input.write30mTokens) * BigInt(5) + BigInt(input.write12hTokens) * BigInt(10)) +
    rate(input.cachedInputUsd) * BigInt(input.cachedTokens) * BigInt(4) + rate(input.outputUsd) * BigInt(input.outputTokens) * BigInt(4));
}
