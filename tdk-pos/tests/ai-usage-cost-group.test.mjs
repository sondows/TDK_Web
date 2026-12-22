import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateUsageGroupNanoUsd, calculateUsageGroupCostNumerator } from "../src/lib/ai-usage-cost-group.ts";
import { formatUsageUsd, formatUsageWon } from "../src/lib/ai-usage-summary-model.ts";

const group = { inputTokens: "1000000", cachedInputTokens: "250000", outputTokens: "500000",
  inputUsd: "2", cachedInputUsd: "0.5", outputUsd: "4", chargesVerified: true };

test("group cost subtracts cached input and counts output only once", () => {
  assert.equal(calculateUsageGroupNanoUsd(group), "3625000000");
});
test("unknown rates and unverified charges cannot become zero cost", () => {
  assert.equal(calculateUsageGroupNanoUsd({ ...group, cachedInputUsd: null }), null);
  assert.equal(calculateUsageGroupNanoUsd({ ...group, chargesVerified: false }), null);
  assert.equal(calculateUsageGroupNanoUsd({ ...group, cachedInputTokens: "1000001" }), null);
  assert.equal(calculateUsageGroupNanoUsd({ ...group, inputTokens: "-1" }), null);
});
test("group totals use exact integers beyond JavaScript safe integer range", () => {
  assert.equal(calculateUsageGroupNanoUsd({ ...group, inputTokens: "9007199254740993", cachedInputTokens: "0", outputTokens: "0" }), "18014398509481986000");
});
test("period cost retains sub-nanodollar amounts until final display",()=>{
  const group={inputTokens:"1",cachedInputTokens:"0",outputTokens:"0",inputUsd:"0.0005",cachedInputUsd:null,outputUsd:"0",chargesVerified:true};
  const numerator=calculateUsageGroupCostNumerator(group);
  assert.equal(numerator,BigInt(500000));
  assert.equal(formatUsageUsd((numerator*BigInt(2)).toString()),"$0.000000001");
  assert.equal(formatUsageWon("3625000000000000",1450),"5,256원");
});
