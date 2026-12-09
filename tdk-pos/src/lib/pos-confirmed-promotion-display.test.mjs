import assert from "node:assert/strict";
import test from "node:test";
import { combinePosDiscountLines, posConfirmedPromotionDisplay } from "./pos-confirmed-promotion-display.ts";

test("assigns only single-item order allocations and preserves every discount once", () => {
  const rules = [{ promotionId: 1, name: "2+1할인", discount: 3000, unassignedAmount: 500,
    allocations: [{ orderId: 10, orderItemIds: [11], amount: 1000 }, { orderId: 20, orderItemIds: [22], amount: 1000 },
      { orderId: 10, orderItemIds: [11, 12], amount: 500 }] },
  { promotionId: 2, name: "리뷰이벤트", discount: 2000, unassignedAmount: 0,
    allocations: [{ orderId: 10, orderItemIds: [11], amount: 2000 }] }];
  const result = posConfirmedPromotionDisplay(rules, new Map([[11, 10], [22, 20]]));
  assert.deepEqual(combinePosDiscountLines([...result.byItem.get(11), ...result.byItem.get(22)]), [
    { promotionId: 1, name: "2+1할인", amount: 2000 }, { promotionId: 2, name: "리뷰이벤트", amount: 2000 }]);
  assert.equal(result.unassigned[0].amount, 1000);
  assert.equal([...result.byItem.values()].flat().reduce((sum, line) => sum + line.amount, 0) + result.unassigned.reduce((sum, line) => sum + line.amount, 0), 5000);
});

test("keeps missing, wrong-order and inconsistent allocations as unassigned", () => {
  const bad = { promotionId: 1, name: "행사", discount: 1000, unassignedAmount: 0,
    allocations: [{ orderId: 10, orderItemIds: [11], amount: 1000 }] };
  assert.equal(posConfirmedPromotionDisplay([bad], new Map([[11, 99]])).unassigned[0].amount, 1000);
  assert.equal(posConfirmedPromotionDisplay([{ ...bad, discount: 2000 }], new Map([[11, 10]])).unassigned[0].amount, 2000);
});
