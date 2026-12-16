import assert from "node:assert/strict";
import test from "node:test";
import { prepareCountedAdminMock } from "../src/lib/ai-admin-token-preflight.ts";
import { adminMaximumCacheCost, adminActualCacheCost, maximumApprovedCacheCost, actualApprovedCacheCost, parseCacheWriteUsd } from "../src/lib/ai-admin-cache-cost.ts";
import { canonicalRequestDigest } from "../src/lib/ai-dispatch-fingerprint.ts";
import { checkBudgetReservation } from "../src/lib/ai-cost-reservation-model.ts";

test("official-shaped mock count covers full immutable multilingual request and binds output limit", async () => {
  for (const text of ["김치찌개", "kimchi stew", "キムチチゲ", "泡菜汤", "泡菜湯"]) {
    const input = { model: "gpt-6-luna", instructions: "Translate the entire restaurant note", input: `메뉴: ${text}\n추가 안내: 포장 가능` };
    const result = await prepareCountedAdminMock(input, async request => {
      assert.deepEqual(request, input); assert.equal(Object.isFrozen(request), true);
      assert.equal("max_output_tokens" in request, false); return { object: "response.input_tokens", input_tokens: 4096 };
    });
    assert.equal(result.inputTokenBound, 4096); assert.equal(result.outputTokenBound, 2048); assert.equal(result.providerRequest.max_output_tokens, 2048);
    assert.equal(result.requestDigest, canonicalRequestDigest(result.providerRequest));
    input.input = "modified"; assert.notEqual(result.providerRequest.input, input.input); assert.equal(Object.isFrozen(result.providerRequest), true);
  }
});
test("unverified or excessive count, unsupported models and unexpected request fields fail closed", async () => {
  const input = { model: "gpt-6-luna", instructions: "instruction", input: "text" };
  for (const response of [{ object: "response.input_tokens", input_tokens: 4097 }, { object: "response.input_tokens", input_tokens: -1 }, { object: "response.input_tokens", input_tokens: 1.5 }, { input_tokens: 1 }, null]) await assert.rejects(prepareCountedAdminMock(input, async () => response));
  await assert.rejects(prepareCountedAdminMock({ ...input, model: "unknown" }, async () => ({ object: "response.input_tokens", input_tokens: 1 })));
  await assert.rejects(prepareCountedAdminMock({ ...input, tools: [] }, async () => ({ object: "response.input_tokens", input_tokens: 1 })));
});
test("cache reservation rounds up and accounts for maximum default write charge", () => {
  for (const modelId of ["gpt-6-luna", "gpt-5.6-luna"]) assert.equal(adminMaximumCacheCost({ modelId, inputUsd: "0.1", cachedInputUsd: "0.01", outputUsd: "0.5", inputTokens: 4096, outputTokens: 2048, cacheTtl: "30m" }), "1536000");
  assert.equal(adminMaximumCacheCost({ modelId: "gpt-6-luna", inputUsd: "0.1", cachedInputUsd: "0.2", outputUsd: "0.5", inputTokens: 4096, outputTokens: 2048, cacheTtl: "30m" }), "1843200");
  const limit = { budgetNanoUsd: "1535999", requestCapNanoUsd: "1535999", spentNanoUsd: "0", reservedNanoUsd: "0" };
  assert.equal(checkBudgetReservation(limit, limit, "1536000"), "LIMIT");
  assert.throws(() => adminMaximumCacheCost({ modelId: "unknown", inputUsd: "1", cachedInputUsd: "0.1", outputUsd: "1", inputTokens: 1, outputTokens: 1, cacheTtl: "30m" }));
  assert.throws(() => adminMaximumCacheCost({ modelId: "gpt-6-luna", inputUsd: "1", cachedInputUsd: "0.1", outputUsd: "1", inputTokens: 1, outputTokens: 1, cacheTtl: "12h" }));
});
test("cache reads and writes are disjoint and reasoning is included only once", () => {
  const input = { modelId: "gpt-6-luna", inputUsd: "1", cachedInputUsd: "0.1", outputUsd: "2", inputTokens: 12000, cachedTokens: 4000, write30mTokens: 3000, write12hTokens: 4000, outputTokens: 10, reasoningTokens: 5 };
  assert.equal(adminActualCacheCost(input), "15170000");
  for (const change of [{ write30mTokens: undefined }, { cachedTokens: 6000 }, { reasoningTokens: 11 }, { modelId: "unknown" }]) assert.throws(() => adminActualCacheCost({ ...input, ...change }));
});
test("approved snapshot preserves eleven-digit write rates and rejects unknown or 12h usage", () => {
  assert.equal(parseCacheWriteUsd("0.00000000125"), BigInt(125));
  assert.equal(maximumApprovedCacheCost({ inputUsd:"1", cachedInputUsd:"0.1", cacheWrite30mUsd:"1.25", outputUsd:"1", inputTokens:100, outputTokens:100, condition:"STANDARD_30M" }), "225000");
  const usage = { inputUsd:"1", cachedInputUsd:"0.1", cacheWrite30mUsd:"1.25", outputUsd:"1", inputTokens:100, cachedTokens:40, write30mTokens:20, write12hTokens:0, outputTokens:50, reasoningTokens:10, totalTokens:150, condition:"STANDARD_30M" };
  assert.equal(actualApprovedCacheCost(usage), "119000");
  for (const change of [{ write30mTokens: undefined }, { write12hTokens: 1 }, { cachedTokens: 90 }, { condition: "UNKNOWN" }, { cacheWrite30mUsd: "0.000000000001" }]) assert.throws(() => actualApprovedCacheCost({ ...usage, ...change }));
});
