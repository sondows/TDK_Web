import test from "node:test";
import assert from "node:assert/strict";
import { parseOpenAiStandardPricing } from "./openai-standard-pricing.ts";

test("reads only the official Standard short-context text token table", () => {
  const markdown = `### Standard pricing data
| Model | Short context input | Short context output | Short context cached input |
| --- | --- | --- | --- |
| gpt-6-luna | $0.10 | $0.50 | $0.01 |
| gpt-5.6-luna | $0.20 | $1.20 | $0.02 |
| gpt-5.5-pro (<272K context length) | $30.00 | $180.00 | - |
### Fast pricing data
| gpt-6-luna | $9 | $9 | $9 |
`;
  assert.deepEqual(parseOpenAiStandardPricing(markdown), [
    { modelId:"gpt-6-luna", inputUsd:"0.10", outputUsd:"0.50", cachedInputUsd:"0.01", cacheStatus:"PRICED" },
    { modelId:"gpt-5.6-luna", inputUsd:"0.20", outputUsd:"1.20", cachedInputUsd:"0.02", cacheStatus:"PRICED" },
    { modelId:"gpt-5.5-pro", inputUsd:"30.00", outputUsd:"180.00", cachedInputUsd:null, cacheStatus:"UNKNOWN" },
  ]);
});

test("keeps unavailable cache price explicit and rejects an unverifiable table", () => {
  assert.equal(parseOpenAiStandardPricing("### Standard pricing data\n| Model | Input | Output | Cached input |\n| gpt-5.5-pro | $30 | $180 | - |\n")[0].cacheStatus,"UNKNOWN");
  assert.throws(() => parseOpenAiStandardPricing("### Standard pricing data\n| Model | Input | Output | Cached input |\n| gpt-6-luna | unknown | $0.50 | $0.01 |\n"),/PRICE_TABLE_INVALID/);
  assert.throws(() => parseOpenAiStandardPricing("### Standard pricing data\n| Model | Output | Input | Cached input |\n| gpt-6-luna | $0.50 | $0.10 | $0.01 |\n"),/PRICE_TABLE_INVALID/);
});
