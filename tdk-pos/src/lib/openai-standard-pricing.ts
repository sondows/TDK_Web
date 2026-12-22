export const OPENAI_STANDARD_PRICING_URL = "https://developers.openai.com/api/docs/pricing.md";

export type OpenAiStandardPrice = { modelId: string; inputUsd: string; outputUsd: string; cachedInputUsd: string | null; cacheStatus: "PRICED" | "UNKNOWN" };
function priceCell(value: string): string | null | undefined {
  if (value.trim() === "-") return null;
  const match = /^\$(0|[1-9]\d{0,6})(?:\.(\d{1,9}))?$/.exec(value.trim());
  if (!match) return undefined;
  return `${match[1]}${match[2] ? `.${match[2]}` : ""}`;
}

/** Parse only the official Standard/short-context text token table; never parse Batch/Fast/tool rows. */
export function parseOpenAiStandardPricing(markdown: string): OpenAiStandardPrice[] {
  if (typeof markdown !== "string" || markdown.length > 1_000_000) throw new Error("PRICE_DOCUMENT_INVALID");
  const start = markdown.indexOf("### Standard pricing data");
  if (start < 0) throw new Error("PRICE_TABLE_MISSING");
  const tail = markdown.slice(start + "### Standard pricing data".length);
  const nextSection = tail.search(/\n###\s/);
  const section = nextSection < 0 ? tail : tail.slice(0, nextSection);
  const rows: OpenAiStandardPrice[] = [];
  let recognizedHeader=false;
  for (const line of section.split(/\r?\n/)) {
    const cells = line.split("|").map(value => value.trim());
    if ((cells[1] ?? "").toLowerCase() === "model") {
      const headings=cells.slice(2,5).map(cell=>cell.toLowerCase());
      recognizedHeader = headings.join("|") === "short context input|short context output|short context cached input" || headings.join("|") === "input|output|cached input";
      continue;
    }
    if (!recognizedHeader) continue;
    const modelId=/^(gpt-[a-z0-9.-]{1,120})(?:\s+\([^|]*\))?$/.exec(cells[1] ?? "")?.[1];
    if (cells.length < 5 || !modelId) continue;
    const inputUsd = priceCell(cells[2]), outputUsd = priceCell(cells[3]), cachedInputUsd = priceCell(cells[4]);
    if (inputUsd === undefined || outputUsd === undefined || cachedInputUsd === undefined || inputUsd === null || outputUsd === null) continue;
    rows.push({ modelId, inputUsd, outputUsd, cachedInputUsd, cacheStatus: cachedInputUsd === null ? "UNKNOWN" : "PRICED" });
  }
  if (!rows.length || new Set(rows.map(row => row.modelId)).size !== rows.length) throw new Error("PRICE_TABLE_INVALID");
  return rows;
}
