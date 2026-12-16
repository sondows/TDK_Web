import assert from "node:assert/strict";
import test from "node:test";
import { actualCostNanoUsd } from "./ai-cost-settlement-model.ts";

const base = { priceVersion: 71, inputUsd: "1", cachedInputUsd: "0.1", outputUsd: "2", inputTokens: 100, cachedInputTokens: 40, outputTokens: 50, reasoningTokens: 20, totalTokens: 150, additionalChargesExcluded: true };

test("cached input and reasoning are not counted twice", () => {
  assert.equal(actualCostNanoUsd(base), "164000");
  assert.equal(actualCostNanoUsd({ ...base, cachedInputTokens: 0, cachedInputUsd: null }), "200000");
});

test("rounds up nanodollars and preserves precision beyond safe Number", () => {
  assert.equal(actualCostNanoUsd({ ...base, inputUsd: "0.000000001", cachedInputUsd: null, outputUsd: "0", inputTokens: 1, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, totalTokens: 1 }), "1");
  assert.equal(actualCostNanoUsd({ ...base, inputUsd: "10000000000", cachedInputUsd: null, outputUsd: "0", inputTokens: 1000, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, totalTokens: 1000 }), "10000000000000000");
});

test("missing or inconsistent information never becomes zero cost", () => {
  for (const change of [{ inputTokens: null }, { outputTokens: -1 }, { cachedInputTokens: null }, { cachedInputTokens: 101 }, { cachedInputUsd: null }, { reasoningTokens: 51 }, { totalTokens: 151 }, { outputTokens: 1.5 }, { inputTokens: 4294967296 }, { additionalChargesExcluded: false }, { priceVersion: 0 }, { outputUsd: "-1" }]) {
    assert.throws(() => actualCostNanoUsd({ ...base, ...change }), /COST_UNVERIFIABLE/);
  }
});
