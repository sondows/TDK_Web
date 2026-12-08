import assert from "node:assert/strict";
import test from "node:test";
import { qrOrderApprovalStatusLabel } from "./qr-order-status-label.ts";

test("QR order approval statuses use the shared customer and staff labels", () => {
  assert.equal(qrOrderApprovalStatusLabel("PENDING"), "승인대기");
  assert.equal(qrOrderApprovalStatusLabel("ACCEPTED"), "승인완료");
  assert.equal(qrOrderApprovalStatusLabel("REJECTED"), "승인거절");
});
