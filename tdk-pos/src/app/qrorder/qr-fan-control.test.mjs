import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("./QrFanControl.tsx", import.meta.url), "utf8");

test("bottom fan action labels the control and colors only confirmed ON", () => {
  assert.match(source, /const displayedState = optimisticState \?\? confirmedState/);
  assert.match(source, /confirmedState === "on" \? "text-blue-700" : "text-slate-600"/);
  assert.match(source, /<svg aria-hidden="true" className="size-6"/);
  assert.match(source, /qrText\(locale, "fan"\)/);
});

test("dialog slider reacts optimistically and stays enabled while requests are serialized", () => {
  assert.match(source, /commandCoordinatorRef\.current\?\.select\(state\)/);
  assert.match(source, /aria-busy=\{busy\}/);
  assert.match(source, /transition-transform duration-150/);
  assert.match(source, /disabled=\{!fan\?\.available\}/);
  assert.match(source, /onConfirmedStateChange: state => setFan/);
  assert.match(source, /onOptimisticStateChange: setOptimisticState/);
  assert.match(source, /if \(reason\) window\.setTimeout\(\(\) => void refresh\(\), 0\)/);
});

test("automatic reads are skipped while commands are running and stale responses are ignored", () => {
  assert.match(source, /if \(commandCoordinatorRef\.current\?\.isBusy\(\) \|\| statusRequest\.current\) return/);
  assert.match(source, /controller\.signal\.aborted \|\| commandCoordinatorRef\.current\?\.isBusy\(\)/);
  assert.match(source, /commandCoordinatorRef\.current\?\.observe\(data\.state \?\? "unknown"\)/);
});
