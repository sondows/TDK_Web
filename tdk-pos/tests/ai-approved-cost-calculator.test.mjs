import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import AiApprovedCostCalculator from "../src/app/admin/(protected)/ai/settings/AiApprovedCostCalculator.tsx";
const model={id:"sample",name:"Sample",inputUsd:"0.1",outputUsd:"0.5",priceApproved:false,priceRecordApproved:true,priceVersion:71,verifiedAt:"2026-01-01"};
test("a stored approved version needing reapproval is clearly a reference estimate",()=>{
  const html=renderToStaticMarkup(React.createElement(AiApprovedCostCalculator,{models:[model],selectedModelId:"sample",exchangeRateWon:1450}));
  assert.match(html,/재승인 전 참고값/);assert.match(html,/0\.00075/);assert.match(html,/71/);
});
test("an unapproved price record cannot be used as an estimate",()=>{
  const html=renderToStaticMarkup(React.createElement(AiApprovedCostCalculator,{models:[{...model,priceRecordApproved:false}],selectedModelId:"sample",exchangeRateWon:1450}));
  assert.match(html,/저장 가격이나 입력값 확인이 필요합니다/);assert.doesNotMatch(html,/0\.00075/);
});
