export type VisitTender = {
  paymentId: number;
  checkoutId: number;
  sessionId: number;
  applied: number;
  couponFace: number | null;
};
export const VISIT_COUPON_FINALIZED = "VISIT_COUPON_FINALIZED";

export function isVisitCoupon(input: { balancePolicy: string | null; cashChangeEnabled: number | null }) {
  return input.balancePolicy === "FORFEIT" && input.cashChangeEnabled !== 1;
}

export function settleVisitTenders(balances: ReadonlyMap<number, number>, tenders: VisitTender[]) {
  const otherBySession = new Map<number, number>();
  for (const tender of tenders) {
    if (tender.couponFace === null) otherBySession.set(tender.sessionId,
      (otherBySession.get(tender.sessionId) ?? 0) + tender.applied);
  }
  const paidBySession = new Map(otherBySession);
  const chronologicalRoom = new Map(balances);
  const sessionsWithCoupon = new Set(tenders.filter(row => row.couponFace !== null).map(row => row.sessionId));
  const coupons = [];
  let reviewAmount = 0;
  for (const tender of tenders.slice().sort((a, b) => a.paymentId - b.paymentId)) {
    const { sessionId, couponFace } = tender;
    const room = chronologicalRoom.get(sessionId) ?? 0;
    if (couponFace === null) {
      if (sessionsWithCoupon.has(sessionId)) reviewAmount += Math.max(0, tender.applied - room);
      chronologicalRoom.set(sessionId, Math.max(0, room - tender.applied));
      continue;
    }
    chronologicalRoom.set(sessionId, Math.max(0, room - couponFace));
    // Keep completed card, cash and other tenders intact while staff review an overpayment.
    const alreadyPaid = paidBySession.get(sessionId) ?? 0;
    const applied = Math.min(couponFace, Math.max(0, (balances.get(sessionId) ?? 0) - alreadyPaid));
    paidBySession.set(sessionId, alreadyPaid + applied);
    coupons.push({ ...tender, face: couponFace, applied, unused: couponFace - applied });
  }
  let remaining = 0;
  let overpaid = 0;
  for (const [sessionId, total] of balances) {
    const difference = total - (paidBySession.get(sessionId) ?? 0);
    remaining += Math.max(0, difference);
    overpaid += Math.max(0, -difference);
  }
  return {
    paidBySession,
    paid: [...paidBySession.values()].reduce((sum, value) => sum + value, 0),
    remaining,
    overpaid,
    checkoutIds: [...new Set(tenders.map(row => row.checkoutId))],
    coupons,
    coupon: {
      face: coupons.reduce((sum, row) => sum + row.face, 0),
      applied: coupons.reduce((sum, row) => sum + row.applied, 0),
      unused: coupons.reduce((sum, row) => sum + row.unused, 0),
      otherPaid: [...otherBySession.values()].reduce((sum, value) => sum + value, 0),
      reviewAmount,
    },
  };
}
