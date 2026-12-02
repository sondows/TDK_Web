import assert from "node:assert/strict";
import test from "node:test";
import { getKdsTableAdvanceAction } from "./kds-model.ts";

const menu = (kind, status, attributes = {}) => ({
  kind: kind === "ADDON" ? "SOLO" : kind, status, items: [{ kind, kdsKind: kind }], ...attributes,
});

test("table press advances each visible menu according to its own state", () => {
  assert.deepEqual([
    menu("POT", "WAITING"), menu("POT", "COOKING"), menu("SOLO", "WAITING"),
    menu("SOLO", "COOKING"), menu("ADDON", "WAITING", { simpleCook: true }), menu("ADDON", "WAITING"),
  ].map(getKdsTableAdvanceAction), [
    "START", "COMPLETE_COUNTDOWN", "START", "COMPLETE_COUNTDOWN", "ADDON_COUNTDOWN", "ADDON_COUNTDOWN",
  ]);
});

test("table press leaves done, cancelled, hidden and pending work alone", () => {
  assert.deepEqual([
    menu("POT", "DONE"), menu("SOLO", "WAITING", { cancelled: true }),
    menu("ADDON", "WAITING", { displayOnlyAsAddon: true }),
    menu("POT", "COOKING", { completionRequestedAtMs: 5 }),
    menu("SOLO", "WAITING", { simpleCook: true }),
  ].map(getKdsTableAdvanceAction), [null, null, null, null, null]);
});
