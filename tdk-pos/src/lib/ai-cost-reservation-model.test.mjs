import assert from "node:assert/strict";
import test from "node:test";
import { checkBudgetReservation, maximumCostNanoUsd, seoulBudgetPeriod } from "./ai-cost-reservation-model.ts";

const price = { priceVersion: 42, inputUsd: "0.5", outputUsd: "2", inputTokenBound: 1000, outputTokenBound: 1000, boundedChargesVerified: true };
const budget = (limit, spent = "0", reserved = "0", cap = "1000000000") => ({ budgetNanoUsd: limit, requestCapNanoUsd: cap, spentNanoUsd: spent, reservedNanoUsd: reserved });
test("maximum cost uses exact combined input/output prices and rounds upward", () => {
  assert.equal(maximumCostNanoUsd(price), "2500000");
  assert.equal(maximumCostNanoUsd({ ...price, inputUsd: "0.000000001", outputUsd: "0", inputTokenBound: 1, outputTokenBound: 1 }), "1");
  assert.equal(maximumCostNanoUsd({ ...price, inputUsd: "0", outputUsd: "0" }), "0");
  for (const input of [{ priceVersion: 0 }, { inputUsd: "-1" }, { outputUsd: "1.0000000001" }, { inputTokenBound: 0 }, { outputTokenBound: -1 }, { inputTokenBound: 272000 }, { boundedChargesVerified: false }]) assert.throws(() => maximumCostNanoUsd({ ...price, ...input }));
});
test("both global and purpose budget include spent and reserved amounts", () => {
  assert.equal(checkBudgetReservation(budget("100", "20", "30"), budget("70", "10", "10"), "50"), "OK");
  assert.equal(checkBudgetReservation(budget("100", "20", "30"), budget("70", "10", "10"), "51"), "LIMIT");
  assert.equal(checkBudgetReservation(budget("1000"), budget("30", "10", "10"), "11"), "LIMIT");
  assert.equal(checkBudgetReservation(budget(null), budget("30"), "1"), "UNCONFIGURED");
  assert.equal(checkBudgetReservation(budget("0"), budget("30"), "0"), "LIMIT");
  assert.equal(checkBudgetReservation(budget("10", "-1"), budget("30"), "1"), "UNCONFIGURED");
  assert.equal(checkBudgetReservation(budget("100", "0", "0", "5"), budget("100"), "6"), "LIMIT");
});
test("Seoul monthly period is independent of the server timezone", () => {
  assert.deepEqual(seoulBudgetPeriod(new Date("2026-12-31T14:59:59Z")), { periodKey: "2026-12", startsAtUtc: "2026-11-30T15:00:00.000Z", endsAtUtc: "2026-12-31T15:00:00.000Z" });
  assert.deepEqual(seoulBudgetPeriod(new Date("2026-12-31T15:00:00Z")), { periodKey: "2027-01", startsAtUtc: "2026-12-31T15:00:00.000Z", endsAtUtc: "2027-01-31T15:00:00.000Z" });
  assert.throws(() => seoulBudgetPeriod(new Date("invalid")));
});
