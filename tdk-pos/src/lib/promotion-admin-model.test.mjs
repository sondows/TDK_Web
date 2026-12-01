import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePromotionInput, promotionAvailability, promotionPeriodsOverlap } from "./promotion-admin-model.ts";
const base={name:"김가루 2+1",menuId:1,enabled:true,kind:"N_PLUS_M",startsAt:null,endsAt:null,buyQuantity:2,rewardQuantity:1};
test("validates configured rule, price and numeric types",()=>{
 assert.equal(parsePromotionInput(base,1000).buyQuantity,2);
 assert.throws(()=>parsePromotionInput({...base,buyQuantity:0},1000),{code:"INVALID_QUANTITY"});
 assert.throws(()=>parsePromotionInput({...base,kind:"AMOUNT",value:1001},1000),{code:"INVALID_VALUE"});
 assert.throws(()=>parsePromotionInput({...base,kind:"PERCENT",value:0},1000),{code:"INVALID_VALUE"});
 assert.equal(parsePromotionInput({...base,kind:"PERCENT",value:100},1000).value,100);
 assert.equal(parsePromotionInput({...base,kind:"FIXED_PRICE",value:0},1000).value,0);
 assert.throws(()=>parsePromotionInput({...base,kind:"FIXED_PRICE",value:1001},1000),{code:"INVALID_VALUE"});
 assert.throws(()=>parsePromotionInput({...base,menuId:"1"},1000),{code:"INVALID_MENU"});
 assert.throws(()=>parsePromotionInput({...base,enabled:"true"},1000),{code:"INVALID_ENABLED"});
 assert.throws(()=>parsePromotionInput(base,999.5),{code:"INVALID_MENU_PRICE"});
});
test("periods use valid KST times and half-open overlap",()=>{
 const a={startsAt:"2026-12-01T11:00:00+09:00",endsAt:"2026-12-02T11:00:00+09:00"};
 const b={startsAt:"2026-12-02T11:00:00+09:00",endsAt:null};
 assert.equal(promotionPeriodsOverlap(a,b),false);
 assert.equal(promotionPeriodsOverlap(a,{startsAt:null,endsAt:null}),true);
 assert.equal(promotionPeriodsOverlap(a,{...b,startsAt:"2026-12-02T10:59:59+09:00"}),true);
 assert.throws(()=>parsePromotionInput({...base,startsAt:"2026-02-30T11:00:00+09:00"},1000),{code:"INVALID_PERIOD"});
 assert.throws(()=>parsePromotionInput({...base,startsAt:"0999-12-01T11:00:00+09:00"},1000),{code:"INVALID_PERIOD"});
 assert.throws(()=>parsePromotionInput({...base,...a,endsAt:a.startsAt},1000),{code:"INVALID_PERIOD"});
});

test("availability uses KST boundaries and the current menu state", () => {
 const rule = { ...base, id: 1, revision: 1, kind: "FIXED_PRICE", value: 950,
  startsAt: "2026-12-01T11:00:00+09:00", endsAt: "2026-12-01T12:00:00+09:00" };
 const menu = { active: true, price: 1000 };
 const start = new Date(rule.startsAt);
 assert.equal(promotionAvailability(rule, menu, new Date(start.getTime() - 1)), "SCHEDULED");
 assert.equal(promotionAvailability(rule, menu, start), "ACTIVE");
 assert.equal(promotionAvailability(rule, menu, new Date(rule.endsAt)), "ENDED");
 assert.equal(promotionAvailability(rule, { ...menu, active: false }, start), "MENU_INACTIVE");
 assert.equal(promotionAvailability(rule, { ...menu, price: 900 }, start), "PRICE_CHANGED");
 assert.equal(promotionAvailability({ ...rule, enabled: false }, menu, start), "DISABLED");
});
