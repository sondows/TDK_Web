import test from "node:test";
import assert from "node:assert/strict";
import { captureHosFullCancelTarget, isHosFullCancelTargetCurrent } from "./hos-full-cancel-ui.ts";

test("confirmation captures the displayed response and does not follow later refreshes", () => {
  const detail = { table: { tableId: 5, tableNo: "10" }, session: { sessionId: 8 }, orderSnapshot: "a".repeat(64) };
  const target = captureHosFullCancelTarget(detail);
  detail.table.tableNo = "11";
  detail.orderSnapshot = "b".repeat(64);
  assert.deepEqual(target, { tableId: 5, tableNo: "10", sessionId: 8, orderSnapshot: "a".repeat(64) });
  assert.equal(isHosFullCancelTargetCurrent(target, 5, 8), true);
  assert.equal(isHosFullCancelTargetCurrent(target, 6, 8), false);
  assert.equal(isHosFullCancelTargetCurrent(target, 5, 9), false);
  assert.equal(isHosFullCancelTargetCurrent(target, 5, undefined), false);
});

test("confirmation requires a valid server snapshot and visit", () => {
  const detail = { table: { tableId: 5, tableNo: "10" }, session: { sessionId: 8 }, orderSnapshot: "a".repeat(64) };
  assert.equal(captureHosFullCancelTarget({ ...detail, session: null }), null);
  assert.equal(captureHosFullCancelTarget({ ...detail, orderSnapshot: "bad" }), null);
  assert.equal(captureHosFullCancelTarget({ ...detail, table: { ...detail.table, tableId: 0 } }), null);
  assert.equal(captureHosFullCancelTarget({ ...detail, session: { sessionId: 0 } }), null);
});
