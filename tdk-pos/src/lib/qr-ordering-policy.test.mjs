import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_BUSINESS_HOURS } from "./qr-business-hours.ts";
import { DEFAULT_QR_ORDER_SETTINGS, inspectStoredQrOrderSettings, QR_ORDER_AUTH_ENABLED_KEY,
  QR_ORDER_MANUAL_ENABLED_KEY, QR_ORDER_START_TIME_KEY } from "./qr-order-settings-model.ts";
import { evaluateQrOrderingAvailability } from "./qr-ordering-policy.ts";

const kst = date => new Date(date + ":00+09:00");
const hours = (openTime, closeTime, breakStart = "", breakEnd = "") => ({
  closed: false, openTime, closeTime, breakStart, breakEnd,
});
const evaluate = (settings, date, schedule) =>
  evaluateQrOrderingAvailability({ ...DEFAULT_QR_ORDER_SETTINGS, ...settings }, kst(date), schedule);

test("manual OFF is distinct from missing defaults and malformed stored values", () => {
  const missing = inspectStoredQrOrderSettings(new Map());
  assert.deepEqual(missing, { settings: DEFAULT_QR_ORDER_SETTINGS, invalid: false });
  const storedOff = inspectStoredQrOrderSettings(new Map([[QR_ORDER_MANUAL_ENABLED_KEY, "false"]]));
  assert.equal(storedOff.invalid, false);
  assert.equal(evaluate(storedOff.settings, "2026-11-29T15:00").reason, "MANUAL_DISABLED");
  assert.equal(inspectStoredQrOrderSettings(new Map([[QR_ORDER_AUTH_ENABLED_KEY, "0"]])).invalid, true);
  assert.equal(inspectStoredQrOrderSettings(new Map([[QR_ORDER_START_TIME_KEY, "21:00"]])).invalid, true);
});

test("manual ON and OFF use the switch at every Seoul time, including break and closure", () => {
  const weekly = Array.from({ length: 7 }, () => hours("11:00", "21:00", "14:00", "17:00"));
  const schedule = { weekly, specialHours: [], closedDates: [{ startDate: "2026-12-01", endDate: "2026-12-01" }],
    holidayRules: [], todayOverride: null };
  for (const date of ["2026-11-30", "2026-12-01"]) {
    for (const time of ["07:11", "10:59", "11:00", "14:30", "16:00", "17:30", "21:00", "23:30"]) {
      for (const manualEnabled of [true, false]) {
        const result = evaluate({ manualEnabled }, `${date}T${time}`, schedule);
        assert.equal(result.allowed, manualEnabled);
        assert.equal(result.reason, manualEnabled ? null : "MANUAL_DISABLED");
      }
    }
  }
  assert.equal(evaluate({ timeMode: "BUSINESS_HOURS" }, "2026-11-30T07:11", schedule).allowed, false);
  assert.equal(evaluate({ timeMode: "SCHEDULED", startTime: "07:00", endTime: "09:00" },
    "2026-11-30T07:11", schedule).allowed, true);
});

test("scheduled hours include the start, exclude the end, and return the next Seoul boundary", () => {
  const scheduled = { timeMode: "SCHEDULED", startTime: "11:00", endTime: "21:00" };
  for (const [time, allowed, next] of [
    ["29T10:59", false, "29T11:00"], ["29T11:00", true, "29T21:00"],
    ["29T20:59", true, "29T21:00"], ["29T21:00", false, "30T11:00"],
  ]) {
    const result = evaluate(scheduled, "2026-11-" + time);
    assert.equal(result.allowed, allowed);
    assert.equal(result.nextChangeAt, kst("2026-11-" + next).toISOString());
  }
  assert.equal(evaluate({ ...scheduled, endTime: scheduled.startTime }, "2026-11-29T11:00").reason, "SETTINGS_INVALID");
});

test("scheduled overnight follows the local date across month boundaries", () => {
  const scheduled = { timeMode: "SCHEDULED", startTime: "18:00", endTime: "02:00" };
  assert.equal(evaluate(scheduled, "2026-11-30T17:59").allowed, false);
  for (const date of ["2026-11-30T18:00", "2026-11-30T23:59", "2026-12-01T00:30", "2026-12-01T01:59"]) {
    const result = evaluate(scheduled, date);
    assert.equal(result.allowed, true);
    assert.equal(result.nextChangeAt, kst("2026-12-01T02:00").toISOString());
  }
  assert.equal(evaluate(scheduled, "2026-12-01T02:00").allowed, false);
});

test("business mode uses regular hours, overnight breaks, closures, and dated exceptions", () => {
  const weekly = Array.from({ length: 7 }, () => ({ ...EMPTY_BUSINESS_HOURS, closed: true }));
  weekly[0] = hours("18:00", "02:00", "23:30", "00:30");
  const schedule = { weekly, specialHours: [{ date: "2026-12-01", hours: hours("11:00", "21:00") }],
    closedDates: [], holidayRules: [], todayOverride: null };
  const at = (date, overrides = {}) => evaluate({ timeMode: "BUSINESS_HOURS", manualEnabled: false }, date, { ...schedule, ...overrides });
  assert.equal(at("2026-11-29T17:59").reason, "BUSINESS_CLOSED");
  assert.deepEqual(at("2026-11-29T18:00").timeRange, { startTime: "18:00", endTime: "02:00" });
  const overnightBreak = at("2026-11-30T00:00");
  assert.equal(overnightBreak.reason, "BUSINESS_BREAK");
  assert.equal(overnightBreak.nextChangeAt, kst("2026-11-30T00:30").toISOString());
  assert.equal(at("2026-11-30T00:30").allowed, true);
  assert.equal(at("2026-11-30T02:00").reason, "BUSINESS_CLOSED");
  assert.equal(at("2026-12-01T11:00").allowed, true);
  assert.equal(at("2026-12-01T11:00", { closedDates: [{ startDate: "2026-12-01", endDate: "2026-12-01" }] }).reason, "BUSINESS_HOLIDAY");
  assert.equal(at("2026-11-30T10:00", { holidayRules: [{ startDate: "2026-11-30", endDate: "2026-11-30",
    mode: "CUSTOM", hours: hours("10:00", "21:00") }] }).allowed, true);
  assert.equal(at("2026-11-29T19:00", { todayOverride: { businessDate: "2026-11-29",
    earlyClose: { mode: "NOW", closedAt: kst("2026-11-29T19:00").toISOString() }, earlyBreak: null } }).allowed, false);
});
