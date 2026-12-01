import assert from "node:assert/strict";
import { test } from "node:test";
import { isVisitCoupon, settleVisitTenders } from "./visit-coupon.ts";

const voucher = { sessionId: 1, checkoutId: 2, paymentId: 1, applied: 20_000, couponFace: 30_000 };
const card = { sessionId: 1, checkoutId: 2, paymentId: 2, applied: 4_000, couponFace: null };
const settle = (net, tenders = [voucher]) => settleVisitTenders(new Map([[1, net]]), tenders);

test("open no-change vouchers cover additional orders up to their recorded face value", () => {
  for (const [net, applied, unused, remaining] of [
    [20_000, 20_000, 10_000, 0], [24_000, 24_000, 6_000, 0], [28_000, 28_000, 2_000, 0],
    [30_000, 30_000, 0, 0], [34_000, 30_000, 0, 4_000], [40_000, 30_000, 0, 10_000],
  ]) {
    const result = settle(net);
    assert.deepEqual([result.coupon.applied, result.coupon.unused, result.remaining], [applied, unused, remaining]);
  }
  assert.equal(isVisitCoupon({ balancePolicy: "FORFEIT", cashChangeEnabled: 0 }), true);
  assert.equal(isVisitCoupon({ balancePolicy: "FORFEIT", cashChangeEnabled: 1 }), false);
  assert.equal(isVisitCoupon({ balancePolicy: "CASH_CHANGE", cashChangeEnabled: 0 }), false);
});

test("later tenders remain intact and require review if reduced orders would make them unnecessary", () => {
  assert.deepEqual(settle(34_000, [voucher, card]).coupon,
    { face: 30_000, applied: 30_000, unused: 0, otherPaid: 4_000, reviewAmount: 0 });
  assert.deepEqual(settle(24_000, [voucher, card]).coupon,
    { face: 30_000, applied: 20_000, unused: 10_000, otherPaid: 4_000, reviewAmount: 4_000 });
  const earlierCard = { ...card, paymentId: 0 };
  assert.equal(settle(24_000, [voucher, earlierCard]).coupon.reviewAmount, 0);
});

test("unused credit stays within its physical visit and multiple vouchers share a single available balance", () => {
  const result = settleVisitTenders(new Map([[1, 20_000], [2, 5_000]]), [
    voucher, { ...voucher, paymentId: 2, couponFace: 15_000, applied: 2000 },
  ]);
  assert.equal(result.paidBySession.get(1), 20_000);
  assert.equal(result.paidBySession.has(2), false);
  assert.deepEqual(result.coupons.map(coupon => coupon.applied), [20_000, 0]);
  assert.equal(result.coupon.unused, 25_000);
  assert.equal(result.remaining, 5_000);
  const overpaid = settleVisitTenders(new Map([[1, 20_000], [2, 5000], [3, 0]]), [voucher, { ...card, sessionId: 3 }]);
  assert.equal(overpaid.remaining, 5000);
  assert.equal(overpaid.overpaid, 4000);
});
