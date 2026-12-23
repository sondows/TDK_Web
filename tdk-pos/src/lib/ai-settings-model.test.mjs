import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("../../tests/qr-promotion-test-loader.mjs", import.meta.url);
const { AI_DEFAULTS, validAiSettings } = await import("./ai-settings-model.ts");

test("defaults are disabled, models and costs are unset, with explicit limits", () => {
  assert.ok(validAiSettings(AI_DEFAULTS));
  assert.equal(AI_DEFAULTS.prepaidBilling,true);
  assert.deepEqual([AI_DEFAULTS.orderEnabled, AI_DEFAULTS.translationEnabled, AI_DEFAULTS.entranceEnabled, AI_DEFAULTS.tableEnabled], [false, false, false, false]);
  assert.deepEqual([AI_DEFAULTS.entranceLimit, AI_DEFAULTS.tableLimit, AI_DEFAULTS.customerChars, AI_DEFAULTS.staffChars], [5, 10, 500, 500]);
  assert.equal(AI_DEFAULTS.orderDailyWon, null);
  assert.ok(validAiSettings({ ...AI_DEFAULTS, prepaidBilling:false, dailyBudgetUsd:"5.25", monthlyBudgetUsd:null }));
  assert.ok(validAiSettings({ ...AI_DEFAULTS, orderDailyWon: 0 }));
  assert.ok(validAiSettings({ ...AI_DEFAULTS, customerOrderLimit: 0, customerTranslationLimit: 3, exchangeRateWon: 1450 }));
});
test("server rejects unsupported models, invalid ranges and malformed values", () => {
  const mock = ["mock-text-a", "mock-text-b"];
  assert.equal(validAiSettings({ ...AI_DEFAULTS, orderModel: "mock-text-a" }), false);
  assert.equal(validAiSettings({ ...AI_DEFAULTS, orderModel: "mock-text-a", translationModel: "mock-text-b" }, mock), true);
  assert.equal(validAiSettings({ ...AI_DEFAULTS, orderModel: "mock-image" }, mock), false);
  assert.equal(validAiSettings({ ...AI_DEFAULTS, orderReasoningEffort: "unlimited" }), false);
  for (const changed of [{ entranceLimit: -1 }, { tableLimit: 1.5 }, { customerChars: 0 }, { orderTokens: 999999 },
    { orderTimeout: -1 }, { retentionDays: 0 }, { totalDailyWon: -1 }, { totalMonthlyWon: 1.2 }, { orderEnabled: 1 },
    { customerOrderLimit: -1 }, { customerTranslationLimit: 1.5 }, { exchangeRateWon: 0 }, {dailyBudgetUsd:"NaN"}]) {
    assert.equal(validAiSettings({ ...AI_DEFAULTS, ...changed }), false);
  }
});
