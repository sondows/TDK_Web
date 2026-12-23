import test from "node:test";
import assert from "node:assert/strict";
import { parseModelUsd, validModelPrice, compareModelPrices, compareExactModelUsd, canUseManagedModel } from "./ai-model-policy.ts";

const price = { inputUsd: "0.10", cachedInputUsd: "0.01", cacheStatus: "PRICED", outputUsd: "0.50", serviceTier: "default", conditions: "Standard; 272K", sourceUrl: "https://developers.openai.com/api/docs/pricing", verifiedAt: "2026-12-10" };
test("manual price differences use exact decimals",()=>{
  assert.deepEqual(compareExactModelUsd("0.10","0.11"),{amountDelta:"+$0.01",percentageDelta:"+10.00%"});
  assert.deepEqual(compareExactModelUsd("1.20","1.00"),{amountDelta:"-$0.2",percentageDelta:"-16.66%"});
  assert.deepEqual(compareExactModelUsd("0","0.25"),{amountDelta:"+$0.25",percentageDelta:null});
  assert.equal(compareExactModelUsd("1.0000000000","1"),null);
});
test("price precision, free and unknown remain distinct", () => {
  assert.equal(parseModelUsd("0"), 0n); assert.equal(parseModelUsd("0.000000001"), 1n);
  for (const bad of [null, 0, "-1", "1e-2", "0.0000000001"]) assert.equal(parseModelUsd(bad), null);
  assert.equal(validModelPrice({ ...price, inputUsd: "0" }), true);
  assert.equal(validModelPrice({ ...price, cachedInputUsd: null, cacheStatus: "UNKNOWN" }), true);
  assert.equal(validModelPrice({ ...price, cachedInputUsd: null, cacheStatus: "PRICED" }), false);
  assert.equal(validModelPrice({ ...price, serviceTier: "batch" }), false);
  assert.equal(validModelPrice({ ...price, sourceUrl: "https://openai.com.attacker.test/" }), false);
});
test("price comparisons fail safely on increase, mixed changes and conditions", () => {
  assert.equal(compareModelPrices(price, { ...price, inputUsd: "0.100000000" }), "SAME");
  assert.equal(compareModelPrices(price, { ...price, outputUsd: "0.40" }), "DECREASE");
  assert.equal(compareModelPrices(price, { ...price, inputUsd: "0.11", outputUsd: "0.40" }), "INCREASE");
  assert.equal(compareModelPrices(price, { ...price, conditions: "different context" }), "CONDITIONS_CHANGED");
});
test("authorization ignores price approval and cost data but retains access and purpose checks", () => {
  const state = { accessible: true, enabled: true, purposeEnabled: true, textVerified: true, textSource: price.sourceUrl,
    price, priceReviewRequired: false, boundedRatesVerified: true, shutdownAt: null, maxInputUsd: "0.10", maxCachedInputUsd: "0.01", maxOutputUsd: "0.50", now: Date.parse("2026-12-10T00:00:00Z") };
  assert.equal(canUseManagedModel(state), true);
  for (const patch of [{ accessible: false }, { enabled: false }, { purposeEnabled: false },
    { shutdownAt: "2026-12-09T00:00:00Z" }]) {
    assert.equal(canUseManagedModel({ ...state, ...patch }), false);
  }
  for (const patch of [{price:null},{priceReviewRequired:true},{boundedRatesVerified:false},{price:{...price,cacheStatus:"UNKNOWN",cachedInputUsd:null}}])
    assert.equal(canUseManagedModel({ ...state, ...patch }), true);
  assert.equal(canUseManagedModel({ ...state, maxInputUsd:null, maxCachedInputUsd:null, maxOutputUsd:null }), true);
  assert.equal(canUseManagedModel({ ...state, maxInputUsd:"0", maxCachedInputUsd:"0", maxOutputUsd:"0" }), true);
  assert.equal(canUseManagedModel({ ...state, price:{ ...price, cacheStatus:"UNSUPPORTED", cachedInputUsd:null } }), true);
});
