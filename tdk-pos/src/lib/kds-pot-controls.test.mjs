import assert from "node:assert/strict";
import test from "node:test";
import {
  canCancelKdsTableCompletion, canFinalizeKdsTableCompletion, getKdsTableButtonAction,
  KDS_POT_COMPLETION_COUNTDOWN_SECONDS, resolveKdsIndividualButtonIntent,
} from "./kds-model.ts";

test("pot menu and status buttons separate editing and completion immediately after start", () => {
  const cooking = { status: "COOKING", previousStatus: "WAITING", startSource: "STATUS",
    postCookTimerEligible: true, elapsedSinceStartMs: 100, potControls: true };
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "MENU" }), "OPEN_BOIL_TIME");
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "STATUS" }), "REQUEST_COMPLETE");
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "STATUS", startRequestPending: true }), "QUEUE_COMPLETE_AFTER_START");
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "STATUS", completionRequested: true }), "CANCEL_COMPLETE");
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, button: "MENU", completionRequested: true }), "NO_OP");
  for (const button of ["MENU", "STATUS"]) {
    assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, status: "WAITING", button }), "START");
  }
  assert.equal(resolveKdsIndividualButtonIntent({ ...cooking, potControls: false, button: "STATUS" }), "UNDO_START");
});

test("only the selected pot row uses a strict three-second completion deadline", () => {
  const pot = { status: "COOKING", previousStatus: "WAITING", startSource: "STATUS", changedAtMs: 100 };
  assert.equal(getKdsTableButtonAction([pot], 200, null, 5000, "STATUS", false, true).action, "REQUEST_COMPLETION");
  assert.equal(getKdsTableButtonAction([pot], 200, null, 5000, "STATUS").action, "UNDO_START");
  const duration = KDS_POT_COMPLETION_COUNTDOWN_SECONDS;
  assert.equal(canCancelKdsTableCompletion(100, 3099, duration, true), true);
  assert.equal(canCancelKdsTableCompletion(100, 3100, duration, true), false);
  assert.equal(canFinalizeKdsTableCompletion(100, 3100, duration, true), true);
  assert.equal(canFinalizeKdsTableCompletion(100, 3100, duration), false);
});
