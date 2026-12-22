export type AiUsagePeriod = {
  period: string;
  calls: string;
  access: Record<"TABLE" | "EXTERNAL" | "STAFF" | "ADMIN" | "UNKNOWN", string>;
  inputTokens: string;
  cachedInputTokens: string;
  outputTokens: string;
  reasoningTokens: string;
  reasoningReportedCalls: string;
  unknownUsage: string;
  unknownPrice: string;
  unknownOrigin: string;
  costNumerator: string;
};

export type AiUsageSummary = {
  today: AiUsagePeriod;
  month: AiUsagePeriod;
  checkedAt: string;
  legacyUnverified: string;
};

// Price rates are USD nanodollars per million tokens. The summed numerator
// retains all 15 decimal places until presentation.
const usdScale = BigInt("1000000000000000");
export function formatUsageUsd(numerator: string) {
  const cost = BigInt(numerator);
  const nano = (cost + BigInt(500000)) / BigInt(1000000);
  if (cost > BigInt(0) && nano === BigInt(0)) return "<$0.000000001";
  const whole = nano / BigInt(1000000000);
  const fraction = (nano % BigInt(1000000000)).toString().padStart(9, "0").replace(/0+$/, "");
  return `$${whole.toLocaleString("en-US")}${fraction ? `.${fraction}` : ""}`;
}

export function formatUsageWon(numerator: string, exchangeRateWon: number | null) {
  if (exchangeRateWon === null) return "환율 미설정";
  const raw = BigInt(numerator) * BigInt(exchangeRateWon);
  const won = (raw + usdScale / BigInt(2)) / usdScale;
  return raw > BigInt(0) && won === BigInt(0) ? "1원 미만" : `${won.toLocaleString("ko-KR")}원`;
}
