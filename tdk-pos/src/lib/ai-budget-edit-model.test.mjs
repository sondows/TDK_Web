import test from "node:test";
import assert from "node:assert/strict";
import { validateBudgetChange } from "./ai-budget-edit-model.ts";
test("budget changes preserve settled and reserved amounts using exact integers", () => {
  assert.doesNotThrow(() => validateBudgetChange("120", "100", "20"));
  assert.throws(() => validateBudgetChange("119", "100", "20"), /BUDGET_BELOW_COMMITTED/);
  assert.doesNotThrow(() => validateBudgetChange(null, "100", "20"));
  for (const invalid of ["-1", "1.2", "01", "1e3"]) assert.throws(() => validateBudgetChange(invalid, "0", "0"));
});
