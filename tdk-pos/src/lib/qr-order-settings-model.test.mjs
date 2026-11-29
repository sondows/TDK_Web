import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_QR_ORDER_SETTINGS, parseQrOrderBoolean, parseQrOrderSettings, readStoredQrOrderSettings,
  QR_ORDER_AUTH_ENABLED_KEY, QR_ORDER_END_TIME_KEY, QR_ORDER_MANUAL_ENABLED_KEY, QR_ORDER_START_TIME_KEY,
  QR_ORDER_TIME_MODE_KEY,
} from "./qr-order-settings-model.ts";

test("QR order settings have safe stage-one defaults and are independent", () => {
  assert.deepEqual(DEFAULT_QR_ORDER_SETTINGS, {
    timeMode: "MANUAL", manualEnabled: true, startTime: "11:00", endTime: "21:00", authEnabled: true,
  });
  const result = parseQrOrderSettings({ ...DEFAULT_QR_ORDER_SETTINGS, timeMode: "BUSINESS_HOURS", authEnabled: false });
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.settings.timeMode, "BUSINESS_HOURS");
    assert.equal(result.settings.authEnabled, false);
    assert.equal(result.settings.manualEnabled, true);
  }
});

test("all supported time modes and overnight scheduled intervals are accepted", () => {
  for (const timeMode of ["MANUAL", "BUSINESS_HOURS", "SCHEDULED"]) {
    const result = parseQrOrderSettings({ ...DEFAULT_QR_ORDER_SETTINGS, timeMode, startTime: "18:00", endTime: "02:00" });
    assert.equal(result.success, true, timeMode);
  }
  assert.equal(parseQrOrderSettings({ ...DEFAULT_QR_ORDER_SETTINGS, startTime: "00:00", endTime: "23:59" }).success, true);
});

test("unsupported modes, non-boolean toggles, malformed times and equal times are rejected", () => {
  assert.equal(parseQrOrderSettings({ ...DEFAULT_QR_ORDER_SETTINGS, timeMode: "OTHER" }).success, false);
  assert.equal(parseQrOrderSettings({ ...DEFAULT_QR_ORDER_SETTINGS, manualEnabled: "yes" }).success, false);
  assert.equal(parseQrOrderSettings({ ...DEFAULT_QR_ORDER_SETTINGS, manualEnabled: "true" }).success, false);
  assert.equal(parseQrOrderSettings({ ...DEFAULT_QR_ORDER_SETTINGS, authEnabled: 1 }).success, false);
  for (const [startTime, endTime] of [["9:00", "21:00"], ["24:00", "21:00"], ["12:60", "21:00"], ["12:00", "12:00"]]) {
    assert.equal(parseQrOrderSettings({ ...DEFAULT_QR_ORDER_SETTINGS, startTime, endTime }).success, false);
  }
  assert.equal(parseQrOrderSettings(null).success, false);
  assert.equal(parseQrOrderBoolean(true), true);
  assert.equal(parseQrOrderBoolean(false), false);
  for (const value of ["true", "false", "1", "0", "TRUE", 0, 1, null]) assert.equal(parseQrOrderBoolean(value), null);
});

test("missing or malformed saved values fall back without altering unrelated mode values", () => {
  assert.deepEqual(readStoredQrOrderSettings(new Map()), DEFAULT_QR_ORDER_SETTINGS);
  const stored = readStoredQrOrderSettings(new Map([
    [QR_ORDER_TIME_MODE_KEY, "SCHEDULED"],
    [QR_ORDER_MANUAL_ENABLED_KEY, "false"],
    [QR_ORDER_START_TIME_KEY, "18:00"],
    [QR_ORDER_END_TIME_KEY, "02:00"],
    [QR_ORDER_AUTH_ENABLED_KEY, "false"],
  ]));
  assert.deepEqual(stored, { timeMode: "SCHEDULED", manualEnabled: false, startTime: "18:00", endTime: "02:00", authEnabled: false });
  const malformed = readStoredQrOrderSettings(new Map([
    [QR_ORDER_TIME_MODE_KEY, "UNEXPECTED"],
    [QR_ORDER_MANUAL_ENABLED_KEY, "on"],
    [QR_ORDER_START_TIME_KEY, "10:30"],
    [QR_ORDER_END_TIME_KEY, "10:30"],
    [QR_ORDER_AUTH_ENABLED_KEY, "0"],
  ]));
  assert.deepEqual(malformed, DEFAULT_QR_ORDER_SETTINGS);
});
