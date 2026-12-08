import assert from "node:assert/strict";
import test from "node:test";
import { mapConfirmedPromotions } from "./qr-confirmed-promotion-display.ts";

const entry = { name: "행사", promotionId: 2, revision: 3, amount: 1000, orderId: 10, orderItemIds: [20] };

test("a single unambiguous recorded item appears once beneath its row", () => {
  const mapped = mapConfirmedPromotions([{ orderItemIds: [20] }, { orderItemIds: [21] }], [entry], true);
  assert.deepEqual(mapped.byRow.get(0), [entry]);
  assert.deepEqual(mapped.unassigned, []);
});

test("multiple item, round, or missing identities remain separate from product rows", () => {
  const multi = { ...entry, orderItemIds: [20, 21] };
  const otherRound = { ...entry, orderId: 11, orderItemIds: [21] };
  const uncertain = { ...entry, orderId: null, orderItemIds: [] };
  for (const discounts of [[multi], [entry, otherRound], [uncertain]]) {
    const mapped = mapConfirmedPromotions([{ orderItemIds: [20, 21] }], discounts, true);
    assert.equal(mapped.byRow.size, 0);
    assert.deepEqual(mapped.unassigned, discounts);
    assert.equal(mapped.unassigned.reduce((sum, item) => sum + item.amount, 0),
      discounts.reduce((sum, item) => sum + item.amount, 0));
  }
  const round = mapConfirmedPromotions([{ orderItemIds: [20] }], [entry], false);
  assert.equal(round.byRow.get(0)[0].amount, 1000);
});
