import test from "node:test";
import assert from "node:assert/strict";
const { estimateAiActualCost, estimateAiQuestionCost, rankAiCostModels, formatAiCostScore } = await import("./ai-model-cost-estimate.ts");

const input = { inputTokens: 5000, outputTokens: 500, questionsPerDay: 100, exchangeRateWon: 1450 };
const models = [
  { id:"cheap", name:"Cheap", inputUsd:"0.1", cachedInputUsd:"0.01", outputUsd:"0.5", cacheStatus:"PRICED", priceVerified:true, priceVersion:1, verifiedAt:"2026-12-10", source:"https://developers.openai.com/api/docs/pricing", discovered:true, orderSelectable:false },
  { id:"costly", name:"Costly", inputUsd:"0.2", cachedInputUsd:"0.02", outputUsd:"1.2", cacheStatus:"PRICED", priceVerified:true, priceVersion:2, verifiedAt:"2026-12-10", source:"https://developers.openai.com/api/docs/pricing", discovered:true, orderSelectable:false },
  { id:"unknown", name:"Unknown", inputUsd:null, cachedInputUsd:null, outputUsd:null, cacheStatus:null, priceVerified:false, priceVersion:null, verifiedAt:null, source:null, discovered:true, orderSelectable:false },
];

test("estimate uses approved uncached input and output rates and rounds only for display", () => {
  const result = estimateAiQuestionCost(models[0], input);
  assert.deepEqual(result, { questionUsdMicro: 750n, questionWon: 1n, dailyWon: 109n, monthlyWon: 3263n });
});

test("rankings exclude undiscovered and unapproved prices and support all four comparison bases", () => {
  assert.deepEqual(rankAiCostModels(models, "estimate", input).map(row => row.model.id), ["cheap", "costly"]);
  assert.deepEqual(rankAiCostModels(models, "input", input).map(row => row.model.id), ["cheap", "costly"]);
  assert.deepEqual(rankAiCostModels(models, "cached", input).map(row => row.model.id), ["cheap", "costly"]);
  assert.deepEqual(rankAiCostModels(models, "output", input).map(row => row.model.id), ["cheap", "costly"]);
});

test("invalid rates and token assumptions do not become zero cost", () => {
  assert.equal(estimateAiQuestionCost({ inputUsd:null, outputUsd:"1" }, input), null);
  assert.equal(estimateAiQuestionCost(models[0], { ...input, inputTokens:1.5 }), null);
  assert.deepEqual(rankAiCostModels([{ ...models[0], discovered:false }], "estimate", input), []);
});
test("question rankings use unrounded USD even when both display under one won",()=>{
  const tiny=[{...models[0],id:"z-cheap",inputUsd:"0.00001",outputUsd:"0.00001"},{...models[0],id:"a-costly",inputUsd:"0.00002",outputUsd:"0.00002"}];
  const ranked=rankAiCostModels(tiny,"estimate",input);
  assert.deepEqual(ranked.map(row=>row.model.id),["z-cheap","a-costly"]);
  assert.equal(formatAiCostScore(ranked[0].score,"estimate"),"$0.000000055");
  assert.equal(formatAiCostScore(1n,"input"),"$0.000000001");
});
test("monthly totals retain fractions smaller than one nanodollar per question",()=>{
  const result=estimateAiQuestionCost({inputUsd:"0.000000001",outputUsd:"0"},{inputTokens:20,outputTokens:0,questionsPerDay:1000000,exchangeRateWon:1000000});
  assert.deepEqual(result,{questionUsdMicro:0n,questionWon:0n,dailyWon:0n,monthlyWon:1n});
});

test("actual test-call cost separates cached tokens and returns unknown if usage or cache price is missing",()=>{
  assert.deepEqual(estimateAiActualCost(models[0],{inputTokens:100,cachedInputTokens:20,outputTokens:10}),{costUsdMicro:13n});
  assert.equal(estimateAiActualCost(models[0],{inputTokens:100,cachedInputTokens:null,outputTokens:10}),null);
  assert.equal(estimateAiActualCost({...models[0],cachedInputUsd:null},{inputTokens:100,cachedInputTokens:20,outputTokens:10}),null);
});
