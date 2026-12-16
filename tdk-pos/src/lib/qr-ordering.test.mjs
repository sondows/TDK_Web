import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { DEFAULT_QR_ORDER_SETTINGS, inspectStoredQrOrderSettings, QR_ORDER_AUTH_ENABLED_KEY } from "./qr-order-settings-model.ts";
import * as policy from "./qr-ordering-policy.ts";

function policyWith({ readSettings, readSchedule, authAvailability = () => "READY", env = {} }) {
  const source = readFileSync(new URL("./qr-ordering.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const compiledModule = { exports: {} };
  const dependencies = {
    "server-only": {},
    "@/lib/qr-order-auth": { getQrOrderAuthAvailability: authAvailability, QR_ORDER_AUTH_UNAVAILABLE_MESSAGE: "인증 불가" },
    "@/lib/qr-order-settings": { getStoredQrOrderSettings: readSettings },
    "@/lib/qr-ordering-policy": policy,
    "@/lib/qr-title-settings": { getQrBusinessHoursSchedule: readSchedule },
  };
  runInNewContext(compiled, { exports: compiledModule.exports, module: compiledModule, Response, process: { env },
    console: { error() {} }, require: name => dependencies[name] }, { filename: "qr-ordering.ts" });
  return compiledModule.exports;
}

test("business ordering checks the effective holiday schedule instead of raw dated rules", async () => {
  const normal = { closed:false, openTime:"10:00", closeTime:"20:00", breakStart:"", breakEnd:"" };
  const closed = { closed:true, openTime:"", closeTime:"", breakStart:"", breakEnd:"" };
  const weekly = Array.from({ length:7 }, () => normal);
  const qr = policyWith({
    readSettings: () => ({ invalid:false, settings:{ timeMode:"BUSINESS_HOURS", authEnabled:false } }),
    readSchedule: () => ({ weekly, specialHours:[], closedDates:[], holidayRules:[], effectiveHolidayRules:[{ id:"official", startDate:"2027-03-01", endDate:"2027-03-01", mode:"CUSTOM", hours:closed }], todayOverride:null }),
  });
  const result = await qr.resolveQrOrderingAvailability(new Date("2027-03-01T12:00:00+09:00"));
  assert.equal(result.availability.allowed, false);
});

test("order policy closes on failed settings read, invalid stored mode, or unavailable required authentication", async () => {
  for (const readSettings of [
    () => { throw new Error("settings storage unavailable"); },
    () => inspectStoredQrOrderSettings(new Map([[QR_ORDER_AUTH_ENABLED_KEY, "OFF"]])),
  ]) {
    const qr = policyWith({ readSettings, authAvailability: () => assert.fail("must not proceed to authentication") });
    const status = await qr.getQrOrderingStatus();
    assert.equal(status.authEnabled, true);
    assert.equal(status.availability.allowed, false);
    const response = qr.qrOrderingError(status);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "QR_ORDERING_UNAVAILABLE");
  }
  const qr = policyWith({ readSettings: () => inspectStoredQrOrderSettings(new Map()), authAvailability: () => "UNAVAILABLE" });
  const status = await qr.getQrOrderingStatus();
  assert.equal(status.authEnabled, true);
  assert.equal(status.authUnavailable, true);
  assert.equal((await qr.qrOrderingError(status).json()).code, "QR_AUTH_UNAVAILABLE");
});

test("saved mode and missing setting govern authentication regardless of old environment flags", async () => {
  for (const [value, expected] of [[undefined, true], ["true", true], ["false", false]]) {
    const qr = policyWith({
      readSettings: () => inspectStoredQrOrderSettings(new Map(value === undefined ? [] : [[QR_ORDER_AUTH_ENABLED_KEY, value]])),
      authAvailability: requiresAuth => { assert.equal(requiresAuth, expected); return "READY"; },
      env: { TDK_QR_ORDER_AUTH_ENABLED: String(!expected), TDK_QR_ORDER_AUTH_TEST_OFF: "true" },
    });
    const status = await qr.getQrOrderingStatus();
    assert.equal(status.authEnabled, expected);
    assert.equal(status.availability.allowed, DEFAULT_QR_ORDER_SETTINGS.manualEnabled);
  }
});
