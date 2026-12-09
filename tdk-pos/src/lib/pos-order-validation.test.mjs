import test from "node:test";
import assert from "node:assert/strict";
import { centsToDecimal, decimalToCents, parseRequestedItems } from "./pos-order-input.ts";

test("POS preview and order use the same quantity, option and free item parsing", () => {
  const parsed = parseRequestedItems([{ menuId: 1, qty: 3, isComplimentary: true,
    options: [{ modifierOptionId: 4, qty: 1 }] }, { menuId: 2, qty: 1 }]);
  assert.equal(parsed[0].isComplimentary, true);
  assert.equal(parsed[1].isComplimentary, false);
  assert.equal(parseRequestedItems([{ menuId: 1, qty: 1, isComplimentary: "true" }]), null);
  assert.equal(parseRequestedItems([{ menuId: 1, qty: 0 }]), null);
  assert.equal(parseRequestedItems([{ menuId: 1, qty: 1, options: [{ modifierOptionId: 4, qty: 1 }, { modifierOptionId: 4, qty: 1 }] }]), null);
  assert.equal(centsToDecimal(decimalToCents("4000.00") + decimalToCents("3000.00")), "7000.00");
});
