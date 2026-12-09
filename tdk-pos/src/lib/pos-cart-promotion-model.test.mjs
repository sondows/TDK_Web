import test from "node:test";
import assert from "node:assert/strict";
import { parsePosCartPromotion, posCartPromotionRequest } from "./pos-cart-promotion-model.ts";

test("request preserves session, quantities, options, components and complimentary state", () => {
  const cart = [{ menuId: 4, qty: 3, isComplimentary: true, options: [{ modifierOptionId: 8, qty: 1 }], components: [{ menuComponentId: 9, qty: 2 }] }];
  assert.deepEqual(posCartPromotionRequest(2, null, cart), { tableId: 2, sessionId: null, items: [{ menuId: 4, qty: 3,
    isComplimentary: true, options: [{ modifierOptionId: 8, qty: 1 }], components: [{ menuComponentId: 9, qty: 2 }] }] });
  assert.notDeepEqual(posCartPromotionRequest(2, 3, cart), posCartPromotionRequest(2, 4, cart));
});

test("accepts server totals and rejects inconsistent or stale-shaped discount data", () => {
  const line = { promotionId: 1, menuId: 4, name: "행사", unitPrice: 1000, amount: 1000 };
  const result = { success: true, subtotal: 7000, discount: 1000, expectedTotal: 6000, byLine: { 1: [line] }, unassigned: [] };
  assert.equal(parsePosCartPromotion(result, 2)?.expectedTotal, 6000);
  assert.equal(parsePosCartPromotion(result, 1), null);
  assert.equal(parsePosCartPromotion({ ...result, expectedTotal: 7000 }, 2), null);
  assert.equal(parsePosCartPromotion({ ...result, byLine: {} }, 2), null);
});
