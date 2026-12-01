import assert from "node:assert/strict";
import { test } from "node:test";
import { calculatePromotion, collectPromotionLines, promotionActive, validatePromotionRule } from "./promotion-engine.ts";

const base = { id: 1, revision: 1, menuId: 5, enabled: true, startsAt: null, endsAt: null,
  kind: "N_PLUS_M", buyQuantity: 2, rewardQuantity: 1 };
const now = new Date("2026-12-01T07:11:00+09:00");
const line = (itemId, quantity, extra = {}) => ({ itemId, orderId: itemId, sessionId: 4, menuId: 5,
  orderStatus: "ACCEPTED", itemType: "NORMAL", quantity, cancelledQuantity: 0, unitPrice: 1000, ...extra });
const calc = (rule, lines, previous = 0) => calculatePromotion(rule, lines, 4, now, previous);

test("N+M counts 1 through 10 and adjusts rather than reapplying", () => {
  for (const [buy, reward] of [[2,1],[1,1],[3,1]]) for (let qty = 1; qty <= 10; qty++) {
    const result = calc({ ...base, buyQuantity: buy, rewardQuantity: reward }, [line(1,qty)]);
    assert.equal(result.discount, Math.floor(qty / (buy + reward)) * reward * 1000);
  }
  assert.equal(calc(base, [line(1, 4)], 1000).delta, 0);
  assert.equal(calc(base, [line(1, 3, { cancelledQuantity: 1 })], 1000).delta, -1000);
  assert.equal(calc(base, [line(1, 6, { cancelledQuantity: 1 })], 2000).delta, -1000);
  assert.equal(calc(base, [line(1, 6, { cancelledQuantity: 3 })], 2000).delta, -1000);
  assert.equal(calc(base, [line(1, 3, { cancelledQuantity: 3 })], 1000).delta, -1000);
});

test("split orders, duplicate IDs, sessions and cancellations", () => {
  const rows = [line(1,1), line(2,2), line(3,8,{ sessionId: 8 }), line(4,7,{ orderStatus:"CANCELLED" }),
    line(5,2,{ itemType:"SERVICE" })];
  assert.equal(calc(base, rows).discount, 1000);
  assert.equal(calc(base, [line(1,1),line(2,1),line(3,1)]).discount, 1000);
  assert.equal(calc(base, [line(1,3),line(1,3)]).discount, 1000);
  assert.throws(() => collectPromotionLines([line(1,3),line(1,4)],4,5));
  assert.throws(() => calc(base, [line(1,-1)]));
  assert.equal(calc(base, [line(1,0)]).discount, 0);
  assert.equal(calc(base, [line(1,3,{cancelledQuantity:2}),line(2,2)]).discount, 1000);
});

test("price based discounts use won floor and bounded totals", () => {
  assert.equal(calc({ ...base,kind:"AMOUNT",value:2000 },[line(1,3)]).discount,3000);
  assert.equal(calc({ ...base,kind:"PERCENT",value:10 },[line(1,1,{unitPrice:999})]).discount,99);
  assert.equal(calc({ ...base,kind:"FIXED_PRICE",value:7000 },[line(1,2,{unitPrice:9000})]).discount,4000);
  assert.equal(calc(base,[line(1,2,{unitPrice:1000}),line(2,1,{unitPrice:500})]).discount,500);
  assert.equal(calc(base,[line(1,3,{unitPrice:0})]).discount,0);
  assert.throws(() => validatePromotionRule({...base,buyQuantity:0}));
  assert.throws(() => validatePromotionRule({...base,kind:"PERCENT",value:101}));
});

test("period boundaries, conflict, and frozen prior amounts", () => {
  const rule = {...base,startsAt:"2026-12-01T07:11:00+09:00",endsAt:"2026-12-01T08:00:00+09:00"};
  assert.equal(promotionActive(rule,new Date("2026-11-30T22:10:59Z")),false);
  assert.equal(promotionActive(rule,now),true);
  assert.equal(promotionActive(rule,new Date("2026-11-30T23:00:00Z")),false);
  assert.equal(calc({...base,enabled:false},[line(1,3)],1000).delta,0);
  assert.equal(calculatePromotion(base,[line(1,3)],4,now,0,true).reason,"CONFLICT");
  assert.throws(() => validatePromotionRule({...base,startsAt:"2026-12-01T07:11:00"}));
});
