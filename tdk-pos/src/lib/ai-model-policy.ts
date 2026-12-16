/** Decimal USD values use at most nine fractional digits and never use floating point. */
export function parseModelUsd(value: unknown): bigint | null {
  if (typeof value !== "string" || !/^(?:0|[1-9]\d{0,10})(?:\.\d{1,9})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(1_000_000_000) + BigInt(fraction.padEnd(9, "0"));
}

export function compareExactModelUsd(current: string | null | undefined, next: string): { amountDelta:string; percentageDelta:string|null } | null {
  const before=parseModelUsd(current), after=parseModelUsd(next);
  if (before===null || after===null) return null;
  const zero=BigInt(0), unit=BigInt(1000000000), hundred=BigInt(100);
  const difference=after-before, absolute=difference<zero ? -difference : difference;
  const whole=absolute/unit, fraction=(absolute%unit).toString().padStart(9,"0").replace(/0+$/,"");
  const amountDelta=`${difference>zero ? "+" : difference<zero ? "-" : ""}$${whole}${fraction ? `.${fraction}` : ""}`;
  if (before===zero) return {amountDelta,percentageDelta:null};
  const basisPoints=difference*BigInt(10000)/before, magnitude=basisPoints<zero ? -basisPoints : basisPoints;
  const sign=basisPoints>zero ? "+" : basisPoints<zero ? "-" : "";
  return {amountDelta,percentageDelta:`${sign}${magnitude/hundred}.${(magnitude%hundred).toString().padStart(2,"0")}%`};
}

export type ModelPrice = {
  inputUsd: string; cachedInputUsd: string | null; cacheStatus: "PRICED" | "UNSUPPORTED" | "UNKNOWN";
  outputUsd: string; serviceTier: string; conditions: string; sourceUrl: string; verifiedAt: string;
};

/** Official HTTPS links are references, never user-controlled server fetch targets. */
export function officialOpenAiSource(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      (url.hostname === "developers.openai.com" || url.hostname === "platform.openai.com" || url.hostname === "openai.com");
  } catch { return false; }
}

export function validModelPrice(price: ModelPrice): boolean {
  if (!price || parseModelUsd(price.inputUsd) === null || parseModelUsd(price.outputUsd) === null ||
      price.serviceTier !== "default" || typeof price.conditions !== "string" || !price.conditions.trim() ||
      typeof price.sourceUrl !== "string" || !officialOpenAiSource(price.sourceUrl) ||
      typeof price.verifiedAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(price.verifiedAt) ||
      !Number.isFinite(Date.parse(price.verifiedAt)) || new Date(price.verifiedAt).toISOString().slice(0, 10) !== price.verifiedAt) return false;
  if (price.cacheStatus === "PRICED") return parseModelUsd(price.cachedInputUsd) !== null;
  return (price.cacheStatus === "UNSUPPORTED" || price.cacheStatus === "UNKNOWN") && price.cachedInputUsd === null;
}

export function compareModelPrices(oldPrice: ModelPrice, next: ModelPrice): "INVALID" | "CONDITIONS_CHANGED" | "INCREASE" | "DECREASE" | "SAME" {
  if (!validModelPrice(oldPrice) || !validModelPrice(next)) return "INVALID";
  if (oldPrice.serviceTier !== next.serviceTier || oldPrice.conditions !== next.conditions || oldPrice.cacheStatus !== next.cacheStatus) return "CONDITIONS_CHANGED";
  const before = [parseModelUsd(oldPrice.inputUsd)!, parseModelUsd(oldPrice.outputUsd)!, ...(oldPrice.cachedInputUsd === null ? [] : [parseModelUsd(oldPrice.cachedInputUsd)!])];
  const after = [parseModelUsd(next.inputUsd)!, parseModelUsd(next.outputUsd)!, ...(next.cachedInputUsd === null ? [] : [parseModelUsd(next.cachedInputUsd)!])];
  if (before.some((value, index) => after[index] > value)) return "INCREASE";
  if (before.some((value, index) => after[index] < value)) return "DECREASE";
  return "SAME";
}

export function canUseManagedModel(input: { accessible: boolean; enabled: boolean; purposeEnabled: boolean; textVerified: boolean;
  textSource: string; price: ModelPrice | null; priceReviewRequired: boolean; shutdownAt: string | null;
  boundedRatesVerified: boolean; maxInputUsd: string | null; maxCachedInputUsd: string | null; maxOutputUsd: string | null; now: number }): boolean {
  const { price } = input;
  if (!input.accessible || !input.enabled || !input.purposeEnabled || !input.textVerified || !officialOpenAiSource(input.textSource) ||
      input.priceReviewRequired || !input.boundedRatesVerified || !price || !validModelPrice(price) || price.cacheStatus === "UNKNOWN") return false;
  if (input.shutdownAt !== null && (!Number.isFinite(Date.parse(input.shutdownAt)) || Date.parse(input.shutdownAt) <= input.now)) return false;
  const maxInput = parseModelUsd(input.maxInputUsd), maxCachedInput = parseModelUsd(input.maxCachedInputUsd), maxOutput = parseModelUsd(input.maxOutputUsd);
  if (maxInput === null || maxCachedInput === null || maxOutput === null) return false;
  return parseModelUsd(price.inputUsd)! <= maxInput && parseModelUsd(price.outputUsd)! <= maxOutput &&
    (price.cacheStatus === "UNSUPPORTED" || price.cachedInputUsd !== null && parseModelUsd(price.cachedInputUsd)! <= maxCachedInput!);
}
