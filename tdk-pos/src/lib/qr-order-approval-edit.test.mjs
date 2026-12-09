import test from "node:test";
import assert from "node:assert/strict";
import { hasPositiveQrApprovalQuantity, parseQrApprovalEdit, parseQrApprovalPreviewQuantities, qrApprovalBaselineMatches, qrApprovalEstimatedLineAmount } from "./qr-order-approval-edit.ts";

const valid = () => ({
  baseline: { sessionId: null, visitorAdultCount: 2, visitorChildCount: 0, totalAmount: "30000.00",
    people: { origin: "PENDING", adult: 2, child: 0 }, items: [{ qrOrderItemId: 10, qty: 2 }, { qrOrderItemId: 11, qty: 1 }] },
  visitors: { adult: 3, child: 0 }, quantities: [{ qrOrderItemId: 10, qty: 3 }, { qrOrderItemId: 11, qty: 0 }],
});

test("accepts explicit 0 visitor count and zero quantity while retaining all original item IDs", () => {
  assert.deepEqual(parseQrApprovalEdit(valid()), valid());
});

test("rejects negative, fractional, duplicate, and incomplete edit quantities", () => {
  for (const change of [
    edit => { edit.visitors.adult = -1; },
    edit => { edit.visitors.child = 1.5; },
    edit => { edit.quantities[1].qty = -1; },
    edit => { edit.quantities[0].qty = 100; },
    edit => { edit.quantities[1].qrOrderItemId = 10; },
    edit => { edit.quantities.pop(); },
  ]) {
    const edit = valid();
    change(edit);
    assert.equal(parseQrApprovalEdit(edit), undefined);
  }
});

test("rejects an all-zero order for approval", () => {
  const edit = valid();
  edit.quantities.forEach(row => { row.qty = 0; });
  const parsed = parseQrApprovalEdit(edit);
  assert.ok(parsed);
  assert.equal(hasPositiveQrApprovalQuantity(parsed), false);
});

test("distinguishes no edit from invalid edit payload", () => {
  assert.equal(parseQrApprovalEdit(undefined), null);
  assert.equal(parseQrApprovalEdit(null), undefined);
});

test("preview quantities accept only known item IDs and integer counts from zero to 99", () => {
  const items = [{ qrOrderItemId: 10, qty: 2 }, { qrOrderItemId: 11, qty: 1 }];
  assert.deepEqual(parseQrApprovalPreviewQuantities(null, items), items);
  assert.deepEqual(parseQrApprovalPreviewQuantities('{"10":0,"11":4}', items), [
    { qrOrderItemId: 10, qty: 0 }, { qrOrderItemId: 11, qty: 4 },
  ]);
  for (const invalid of ["not-json", "[]", '{"10":1}', '{"10":1,"11":100}', '{"10":1,"11":1.5}', '{"10":1,"11":1,"99":1}']) {
    assert.equal(parseQrApprovalPreviewQuantities(invalid, items), null);
  }
});

test("detects stale session, visitor, amount, and item snapshots", () => {
  const edit = parseQrApprovalEdit(valid());
  assert.ok(edit);
  const current = { sessionId: null, visitorAdultCount: 2, visitorChildCount: 0, totalAmount: "30000.00",
    items: [{ qrOrderItemId: 10, qty: 2 }, { qrOrderItemId: 11, qty: 1 }] };
  assert.equal(qrApprovalBaselineMatches(edit, current), true);
  assert.equal(qrApprovalBaselineMatches(edit, { ...current, sessionId: 20 }), false);
  assert.equal(qrApprovalBaselineMatches(edit, { ...current, visitorChildCount: 1 }), false);
  assert.equal(qrApprovalBaselineMatches(edit, { ...current, totalAmount: "29999.00" }), false);
  assert.equal(qrApprovalBaselineMatches(edit, { ...current, items: [{ qrOrderItemId: 10, qty: 3 }, current.items[1]] }), false);
});

test("temporary amounts keep per-order addon cost fixed while scaling menu and regular options", () => {
  const potWithAddon = { qty: 2, unitPrice: "12000.00", totalAmount: "29000.00" }; // 2 × (11000 + 1000) + 5000 addon
  assert.equal(qrApprovalEstimatedLineAmount(potWithAddon, 3), 41000);
  assert.equal(qrApprovalEstimatedLineAmount(potWithAddon, 1), 17000);
  assert.equal(qrApprovalEstimatedLineAmount(potWithAddon, 0), 0);
  assert.equal(qrApprovalEstimatedLineAmount(potWithAddon, 2), 29000);
  const sideWithFreeOption = { qty: 1, unitPrice: "8000.00", totalAmount: "8000.00" };
  assert.equal(qrApprovalEstimatedLineAmount(potWithAddon, 3) + qrApprovalEstimatedLineAmount(sideWithFreeOption, 0), 41000);
  assert.equal(qrApprovalEstimatedLineAmount(potWithAddon, 1) + qrApprovalEstimatedLineAmount(sideWithFreeOption, 2), 33000);
});
