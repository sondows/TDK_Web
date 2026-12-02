import assert from "node:assert/strict";
import test from "node:test";
import { isKdsAddonOnly, KDS_ADDON_COMPLETION_COUNTDOWN_SECONDS, kdsCompletionCountdownMs, remainingKdsCompletionSeconds } from "./kds-model.ts";

test("completion from WAITING is scoped to add-on tasks", () => {
  assert.equal(isKdsAddonOnly([{ kind: "ADDON" }, { kind: "COMPONENT" }]), true);
  assert.equal(isKdsAddonOnly([{ kind: "ADDON", kdsKind: "ADDON" }]), true);
  for (const items of [
    [],
    [{ kind: "COMPONENT" }],
    [{ kind: "SOLO" }],
    [{ kind: "POT" }, { kind: "ADDON" }],
    [{ kind: "ADDON", kdsKind: "SOLO" }],
  ]) assert.equal(isKdsAddonOnly(items), false);
});

test("the add-on countdown reuses the existing display with a fixed three-second window", () => {
  const duration = KDS_ADDON_COMPLETION_COUNTDOWN_SECONDS;
  assert.equal(kdsCompletionCountdownMs(duration), 3000);
  assert.deepEqual([0, 999, 1000, 1999, 2000, 2999].map(elapsed =>
    remainingKdsCompletionSeconds(42, 42 + elapsed, duration)), [3, 3, 2, 2, 1, 1]);
});
