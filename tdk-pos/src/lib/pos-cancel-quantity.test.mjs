import assert from "node:assert/strict";
import test from "node:test";
import { nextPosCancelQuantity } from "./pos-cancel-quantity.ts";

test("reduce, remove and restore a cancellation draft without exceeding its allowed quantity", () => {
  assert.equal(nextPosCancelQuantity(2, 2, "decrease"), 1);
  assert.equal(nextPosCancelQuantity(3, 3, "remove"), 0);
  assert.equal(nextPosCancelQuantity(0, 3, "increase"), 1);
  assert.equal(nextPosCancelQuantity(0, 3, "decrease"), 0);
  assert.equal(nextPosCancelQuantity(3, 3, "increase"), 3);
});
