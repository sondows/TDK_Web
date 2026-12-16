import test from "node:test";
import assert from "node:assert/strict";
import { canShowHosConfirmedDiscounts, validHosConfirmedAmounts } from "./hos-confirmed-discount-display.ts";

const amounts = { subtotal: 24000, promotionDiscount: 1000, sessionDiscountTotal: 1000, totalDiscount: 2000, finalTotal: 22000 };
const discounts = { byItem: [{ eventId: 8, orderId: 1, orderItemId: 2, menuId: 3, name: "2+1", amount: 1000 }], unassigned: [], sessionDiscounts: [{ id: 7, amount: 1000, name: "SNS" }] };
const items = new Map([[2, { orderId: 1, menuId: 3 }]]);
test("accepts actual item and session discounts when totals and identities match", () => {
  assert.equal(validHosConfirmedAmounts(amounts), true);
  assert.equal(canShowHosConfirmedDiscounts(discounts, amounts, 1000, items, false), true);
  assert.equal(canShowHosConfirmedDiscounts({ ...discounts, byItem: [], unassigned: [{ amount: 1000 }] }, amounts, 1000, items, false), true);
  assert.equal(canShowHosConfirmedDiscounts({ ...discounts, byItem: [], unassigned: [] }, { ...amounts, promotionDiscount: 0, totalDiscount: 1000, finalTotal: 23000 }, 0, items, false), true);
});
test("keeps verified total independent of broken detail and rejects stale or duplicate discount rows", () => {
  assert.equal(canShowHosConfirmedDiscounts(discounts, amounts, 1000, new Map([[2, { orderId: 4, menuId: 3 }]]), false), false);
  assert.equal(canShowHosConfirmedDiscounts(discounts, amounts, 1000, items, true), false);
  assert.equal(canShowHosConfirmedDiscounts({ ...discounts, byItem: [discounts.byItem[0], discounts.byItem[0]] }, amounts, 1000, items, false), false);
  assert.equal(canShowHosConfirmedDiscounts(discounts, amounts, 0, items, false), false);
  assert.equal(validHosConfirmedAmounts(undefined), false);
  assert.equal(validHosConfirmedAmounts({ ...amounts, finalTotal: NaN }), false);
  assert.equal(validHosConfirmedAmounts({ ...amounts, totalDiscount: 1000 }), false);
});
