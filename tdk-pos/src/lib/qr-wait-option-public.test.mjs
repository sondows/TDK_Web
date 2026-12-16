import assert from "node:assert/strict";
import test from "node:test";
import { publicQrWaitOptions } from "./qr-wait-option-public.ts";

test("customer wait-order options never expose kitchen snapshots", () => {
  const result = publicQrWaitOptions([{ modifierOptionId: 3, qty: 1, optionName: "Mild", unitPrice: "0.00", snapshot: { kitchenDescription: "secret" } }]);
  assert.deepEqual(result, [{ modifierOptionId: 3, qty: 1, optionName: "Mild", unitPrice: "0.00" }]);
  assert.doesNotMatch(JSON.stringify(result), /secret|snapshot/);
});
