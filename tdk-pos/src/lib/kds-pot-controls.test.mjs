import assert from "node:assert/strict";
import test from "node:test";
import {
  canCancelKdsTableCompletion, canFinalizeKdsTableCompletion, getKdsTableButtonAction,
  KDS_POT_COMPLETION_COUNTDOWN_SECONDS, resolveKdsIndividualButtonIntent, transitionKdsLinkedAddonState,
} from "./kds-model.ts";

test("pot status undoes its own recent start while the menu button retains time editing", () => {
  const cooking = { status: "COOKING", previousStatus: "WAITING", startSource: "STATUS",
    postCookTimerEligible: true, elapsedSinceStartMs: 100, potControls: true };
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "MENU" }), "OPEN_BOIL_TIME");
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "STATUS" }), "UNDO_START");
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "STATUS", elapsedSinceStartMs: 3001 }), "REQUEST_COMPLETE");
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "STATUS", startRequestPending: true,
    pendingStartButton: "STATUS", pendingStartElapsedMs: 100 }), "QUEUE_UNDO_START");
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "STATUS", startRequestPending: true,
    pendingStartButton: "MENU", pendingStartElapsedMs: 100 }), "QUEUE_COMPLETE_AFTER_START");
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "STATUS", completionRequested: true }), "CANCEL_COMPLETE");
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "MENU", completionRequested: true }), "NO_OP");
  for (const button of ["MENU", "STATUS"]) {
    assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, status: "WAITING", button }), "START");
  }
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, potControls: false, button: "STATUS" }), "UNDO_START");
});

test("a queued menu undo applies the same server-approved grace to its linked add-on", () => {
  const addon = { status: "COOKING", changedAtMs: 1000, cookingGroupId: null, cookingStartedAtMs: 1000,
    cookingCompletedAtMs: null, previousState: { status: "WAITING", cookingGroupId: null,
      cookingStartedAtMs: null, cookingCompletedAtMs: null } };
  assert.equal(transitionKdsLinkedAddonState(addon, "UNDO_START", 4100, 3000), null);
  const undone = transitionKdsLinkedAddonState(addon, "UNDO_START", 4100, 3000, true);
  assert.equal(undone.status, "WAITING");
  assert.equal(undone.cookingStartedAtMs, null);
});

test("only the selected pot row uses a strict three-second completion deadline", () => {
  const pot = { status: "COOKING", previousStatus: "WAITING", startSource: "STATUS", changedAtMs: 100, bulkStartId: "batch" };
  assert.equal(getKdsTableButtonAction([pot], 200, null, 5000, "STATUS", false, true).action, "UNDO_START");
  assert.equal(getKdsTableButtonAction([pot], 3101, null, 5000, "STATUS", false, true).action, "REQUEST_COMPLETION");
  assert.equal(getKdsTableButtonAction([pot], 200, null, 5000, "STATUS").action, "UNDO_START");
  const duration = KDS_POT_COMPLETION_COUNTDOWN_SECONDS;
  assert.equal(canCancelKdsTableCompletion(100, 3099, duration, true), true);
  assert.equal(canCancelKdsTableCompletion(100, 3100, duration, true), false);
  assert.equal(canFinalizeKdsTableCompletion(100, 3100, duration, true), true);
  assert.equal(canFinalizeKdsTableCompletion(100, 3100, duration), false);
});
