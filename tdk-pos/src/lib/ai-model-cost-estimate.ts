export type AiCostBasis = "estimate" | "input" | "cached" | "output";
export type AiCostModel = {
  id: string;
  name: string;
  inputUsd: string | null;
  cachedInputUsd: string | null;
  outputUsd: string | null;
  cacheStatus: string | null;
  priceVerified: boolean;
  priceVersion: number | null;
  verifiedAt: string | null;
  source: string | null;
  discovered: boolean;
  orderSelectable: boolean;
};
export type AiEstimateInput = { inputTokens: number; outputTokens: number; questionsPerDay: number; exchangeRateWon: number };
export type AiUsageInput = { inputTokens:number|null; cachedInputTokens:number|null; outputTokens:number|null };

const MAX_TOKENS = 10000000;
function safeCount(value: number, min: number, max: number) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}
function usdNano(value: string | null): bigint | null {
  if (value === null || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,9})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(1000000000) + BigInt(fraction.padEnd(9, "0"));
}
function roundedDiv(numerator: bigint, denominator: bigint) {
  return (numerator + denominator / BigInt(2)) / denominator;
}
function usdMicroFromNanoCost(costNanoUsd: bigint) {
  return roundedDiv(costNanoUsd, BigInt(1000));
}
export function formatUsdMicro(value: bigint) {
  const whole = value / BigInt(1000000);
  const fraction = String(value % BigInt(1000000)).padStart(6, "0").replace(/0+$/, "");
  return fraction ? `$${whole}.${fraction}` : `$${whole}`;
}
export function formatWon(value: bigint) {
  return `${value.toLocaleString("en-US")}원`;
}
/** Exact decimal display: estimate score has 15 fractional USD digits; token rates have nine. */
export function formatAiCostScore(score:bigint, basis:AiCostBasis) {
  const digits = basis === "estimate" ? 15 : 9, unit = BigInt(10) ** BigInt(digits);
  const fraction = String(score % unit).padStart(digits,"0").replace(/0+$/,"");
  return `$${score / unit}${fraction ? `.${fraction}` : ""}`;
}

export function estimateAiQuestionCost(price: Pick<AiCostModel, "inputUsd" | "outputUsd">, input: AiEstimateInput) {
  if (!safeCount(input.inputTokens, 0, MAX_TOKENS) || !safeCount(input.outputTokens, 0, MAX_TOKENS) ||
      !safeCount(input.questionsPerDay, 0, 1000000) || !safeCount(input.exchangeRateWon, 1, 1000000)) return null;
  const inRate = usdNano(price.inputUsd), outRate = usdNano(price.outputUsd);
  if (inRate === null || outRate === null) return null;
  const numerator = inRate * BigInt(input.inputTokens) + outRate * BigInt(input.outputTokens);
  const dayNumerator = numerator * BigInt(input.questionsPerDay);
  const wonDenominator = BigInt(1000000000000000), rate=BigInt(input.exchangeRateWon);
  return {
    questionUsdMicro: roundedDiv(numerator, BigInt(1000000000)),
    questionWon: roundedDiv(numerator * rate, wonDenominator),
    dailyWon: roundedDiv(dayNumerator * rate, wonDenominator),
    monthlyWon: roundedDiv(dayNumerator * BigInt(30) * rate, wonDenominator),
  };
}

export function estimateAiActualCost(price: Pick<AiCostModel, "inputUsd" | "cachedInputUsd" | "outputUsd" | "cacheStatus">, usage:AiUsageInput) {
  if (usage.inputTokens === null || usage.cachedInputTokens === null || usage.outputTokens === null ||
      !safeCount(usage.inputTokens,0,MAX_TOKENS) || !safeCount(usage.cachedInputTokens,0,MAX_TOKENS) ||
      !safeCount(usage.outputTokens,0,MAX_TOKENS) || usage.cachedInputTokens > usage.inputTokens) return null;
  const inRate=usdNano(price.inputUsd), outRate=usdNano(price.outputUsd);
  if (inRate===null || outRate===null) return null;
  const cachedRate=price.cacheStatus === "UNSUPPORTED" && usage.cachedInputTokens===0 ? BigInt(0) : usdNano(price.cachedInputUsd);
  if (cachedRate===null) return null;
  const amount=(inRate*BigInt(usage.inputTokens-usage.cachedInputTokens)+cachedRate*BigInt(usage.cachedInputTokens)+outRate*BigInt(usage.outputTokens))/BigInt(1000000);
  return { costUsdMicro:usdMicroFromNanoCost(amount) };
}

function basisScore(model: AiCostModel, basis: AiCostBasis, input: AiEstimateInput): bigint | null {
  if (!model.priceVerified || !model.discovered) return null;
  if (basis === "estimate") {
    if (!safeCount(input.inputTokens,0,MAX_TOKENS) || !safeCount(input.outputTokens,0,MAX_TOKENS)) return null;
    const inRate=usdNano(model.inputUsd), outRate=usdNano(model.outputUsd);
    return inRate === null || outRate === null ? null : inRate * BigInt(input.inputTokens) + outRate * BigInt(input.outputTokens);
  }
  const raw = basis === "input" ? model.inputUsd : basis === "cached" ? model.cachedInputUsd : model.outputUsd;
  if (basis === "cached" && model.cacheStatus !== "PRICED") return null;
  return usdNano(raw);
}
export function rankAiCostModels(models: readonly AiCostModel[], basis: AiCostBasis, input: AiEstimateInput, limit = 5) {
  const ranked = models.flatMap(model => {
    const score = basisScore(model, basis, input);
    return score === null ? [] : [{ model, score }];
  }).sort((a, b) => a.score < b.score ? -1 : a.score > b.score ? 1 : a.model.id.localeCompare(b.model.id));
  const minimum = ranked[0]?.score ?? null;
  const maximum = ranked.reduce<bigint | null>((best, item) => best === null || item.score > best ? item.score : best, null);
  return ranked.slice(0, Math.max(0, Math.min(ranked.length, limit))).map((item, index) => ({
    ...item,
    rank: index + 1,
    percent: maximum === null || maximum === BigInt(0) ? 0 : Number(item.score * BigInt(10000) / maximum) / 100,
    cheapestMultiple: minimum === null || minimum === BigInt(0) ? null : Number(item.score * BigInt(100) / minimum) / 100,
  }));
}
