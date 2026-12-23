function parseModelUsd(value:unknown):bigint|null {
  if(typeof value!=="string"||!/^(?:0|[1-9]\d{0,10})(?:\.\d{1,9})?$/.test(value))return null;
  const [whole,fraction=""]=value.split(".");return BigInt(whole)*BigInt(1_000_000_000)+BigInt(fraction.padEnd(9,"0"));
}

export function usdBudgetToNano(value: string | null): string | null {
  if (value === null) return null;
  const parsed = parseModelUsd(value);
  if (parsed === null || parsed >= BigInt(10) ** BigInt(30)) throw new Error("INVALID_BUDGET");
  return parsed.toString();
}

export function maxRequestCostNanoUsd(input: {
  inputUsd: string | null; cachedInputUsd: string | null; cacheStatus: "PRICED" | "UNSUPPORTED" | "UNKNOWN" | null;
  outputUsd: string | null; inputTokens: number; outputTokens: number;
}): string | null {
  const inputRate = parseModelUsd(input.inputUsd), outputRate = parseModelUsd(input.outputUsd);
  if (inputRate === null || outputRate === null || input.cacheStatus === "UNKNOWN" ||
      input.cacheStatus === "PRICED" && parseModelUsd(input.cachedInputUsd) === null ||
      input.cacheStatus === null || !Number.isSafeInteger(input.inputTokens) || input.inputTokens < 0 ||
      !Number.isSafeInteger(input.outputTokens) || input.outputTokens < 0) return null;
  const cachedRate = input.cacheStatus === "PRICED" ? parseModelUsd(input.cachedInputUsd)! : inputRate;
  const highestInputRate = inputRate > cachedRate ? inputRate : cachedRate;
  const numerator = highestInputRate * BigInt(input.inputTokens) + outputRate * BigInt(input.outputTokens);
  const nano = (numerator + BigInt(999999)) / BigInt(1000000);
  return nano < BigInt(10) ** BigInt(30) ? nano.toString() : null;
}
