import test from "node:test";
import assert from "node:assert/strict";
import { usdBudgetToNano, maxRequestCostNanoUsd } from "./ai-cost-control-model.ts";

test("budgets convert exact USD strings to nanodollars",()=>{
  assert.equal(usdBudgetToNano("12.345"),"12345000000");
  assert.throws(()=>usdBudgetToNano("-1"),/INVALID_BUDGET/);
});

test("request reserve uses the more expensive of cached and uncached input rates",()=>{
  assert.equal(maxRequestCostNanoUsd({inputUsd:"10",cachedInputUsd:"2",cacheStatus:"PRICED",outputUsd:"20",inputTokens:10,outputTokens:20}),"500000");
  assert.equal(maxRequestCostNanoUsd({inputUsd:"10",cachedInputUsd:null,cacheStatus:"UNKNOWN",outputUsd:"20",inputTokens:10,outputTokens:20}),null);
  assert.equal(maxRequestCostNanoUsd({inputUsd:null,cachedInputUsd:null,cacheStatus:null,outputUsd:"20",inputTokens:10,outputTokens:20}),null);
});
