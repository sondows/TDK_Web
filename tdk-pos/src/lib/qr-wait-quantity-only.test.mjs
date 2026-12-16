import assert from "node:assert/strict";
import test from "node:test";
import { qrWaitQuantityOnly } from "./qr-wait-quantity-only.ts";

const rows = [{ id: 1, menuId: 4, quantity: 2, estimatedUnitPrice: "1000.00", estimatedLineTotal: "2300.00",
  optionIdsJson: JSON.stringify([{ modifierOptionId: 6, qty: 1, snapshot: { kitchenDescription: "old" } }]) }];
test("quantity-only edits preserve the saved price and independent add-on amount", () => {
  assert.deepEqual(qrWaitQuantityOnly(rows, [{ menuId: 4, qty: 3, options: [{ modifierOptionId: 6, qty: 1 }] }]),
    { updates: [{ id: 1, quantity: 3, lineTotal: "3300.00" }], total: "3300.00" });
});
test("changed or duplicate options cannot use the quantity-only path", () => {
  assert.equal(qrWaitQuantityOnly(rows, [{ menuId: 4, qty: 3, options: [{ modifierOptionId: 7, qty: 1 }] }]), null);
  assert.equal(qrWaitQuantityOnly(rows, [{ menuId: 4, qty: 3, options: [{ modifierOptionId: 6, qty: 1 }, { modifierOptionId: 6, qty: 1 }] }]), null);
});
