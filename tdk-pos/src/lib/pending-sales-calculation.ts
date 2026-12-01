import { settleVisitTenders, type VisitTender } from "@/lib/visit-coupon";

type Session = { sessionId: number; groupId: number | null };
type Merge = { sourceSessionId: number; destinationSessionId: number };
type Item = { orderItemId: number; sessionId: number; qty: number; unitPrice: string; itemType: "NORMAL" | "COMPONENT" | "SERVICE"; status: string };
type Cancellation = { orderItemId: number; cancelledQty: number };
type Discount = { sessionId: number; discountAmount: string };
type CheckoutLink = { checkoutId: number; orderItemId: number; status: string };
type Payment = { checkoutId: number; appliedAmount: string };

export function calculatePendingSales(input: {
  sessions: Session[];
  merges: Merge[];
  items: Item[];
  cancellations: Cancellation[];
  discounts: Discount[];
  checkoutLinks: CheckoutLink[];
  payments: Payment[];
  visitTenders?: VisitTender[];
}): { amount: number; count: number } {
  const parent = new Map(input.sessions.map(session => [session.sessionId, session.sessionId]));
  const root = (id: number): number => {
    const next = parent.get(id);
    if (next === undefined || next === id) return id;
    const result = root(next);
    parent.set(id, result);
    return result;
  };
  const join = (left: number, right: number) => {
    if (parent.has(left) && parent.has(right)) parent.set(root(left), root(right));
  };
  const firstByGroup = new Map<number, number>();
  for (const session of input.sessions) {
    if (session.groupId === null) continue;
    const first = firstByGroup.get(session.groupId);
    if (first === undefined) firstByGroup.set(session.groupId, session.sessionId);
    else join(first, session.sessionId);
  }
  for (const merge of input.merges) join(merge.sourceSessionId, merge.destinationSessionId);

  const cancelledByItem = new Map<number, number>();
  for (const row of input.cancellations)
    cancelledByItem.set(row.orderItemId, (cancelledByItem.get(row.orderItemId) ?? 0) + row.cancelledQty);
  const grossByRoot = new Map<number, number>();
  const grossBySession = new Map<number, number>();
  const rootByItem = new Map<number, number>();
  for (const item of input.items) {
    if (item.status === "CANCELLED" || !parent.has(item.sessionId)) continue;
    const effectiveQty = Math.max(0, item.qty - (cancelledByItem.get(item.orderItemId) ?? 0));
    if (!effectiveQty) continue;
    const key = root(item.sessionId);
    rootByItem.set(item.orderItemId, key);
    const gross = item.itemType === "SERVICE" ? 0 : effectiveQty * Number(item.unitPrice);
    grossByRoot.set(key, (grossByRoot.get(key) ?? 0) + gross);
    grossBySession.set(item.sessionId, (grossBySession.get(item.sessionId) ?? 0) + gross);
  }
  const discountsByRoot = new Map<number, number>();
  const discountsBySession = new Map<number, number>();
  for (const row of input.discounts) {
    if (!parent.has(row.sessionId)) continue;
    const key = root(row.sessionId);
    discountsByRoot.set(key, (discountsByRoot.get(key) ?? 0) + Number(row.discountAmount));
    discountsBySession.set(row.sessionId, (discountsBySession.get(row.sessionId) ?? 0) + Number(row.discountAmount));
  }
  const checkoutIdsByRoot = new Map<number, Set<number>>();
  for (const link of input.checkoutLinks) {
    if (link.status === "CANCELLED" || link.status === "REFUNDED") continue;
    const key = rootByItem.get(link.orderItemId);
    if (key === undefined) continue;
    if (!checkoutIdsByRoot.has(key)) checkoutIdsByRoot.set(key, new Set());
    checkoutIdsByRoot.get(key)!.add(link.checkoutId);
  }
  const paidByCheckout = new Map<number, number>();
  for (const payment of input.payments)
    paidByCheckout.set(payment.checkoutId, (paidByCheckout.get(payment.checkoutId) ?? 0) + Number(payment.appliedAmount));

  const couponRoots = new Set(input.visitTenders?.filter(tender => tender.couponFace !== null).map(tender => root(tender.sessionId)));
  const couponDueByRoot = new Map<number, number>();
  if (couponRoots.size) {
    const balances = new Map(input.sessions.map(({ sessionId }) => [sessionId,
      Math.max(0, Math.floor((grossBySession.get(sessionId) ?? 0) - (discountsBySession.get(sessionId) ?? 0)))]));
    const { paidBySession } = settleVisitTenders(balances, input.visitTenders ?? []);
    for (const [id, total] of balances) {
      const key = root(id);
      if (!couponRoots.has(key)) continue;
      couponDueByRoot.set(key, (couponDueByRoot.get(key) ?? 0) + Math.max(0, total - (paidBySession.get(id) ?? 0)));
    }
  }

  let amount = 0;
  let count = 0;
  for (const [key, gross] of grossByRoot) {
    const paid = [...(checkoutIdsByRoot.get(key) ?? [])].reduce((sum, checkoutId) => sum + (paidByCheckout.get(checkoutId) ?? 0), 0);
    const remaining = couponDueByRoot.get(key) ?? Math.max(0, Math.floor(gross - (discountsByRoot.get(key) ?? 0) - paid));
    if (remaining > 0) { amount += remaining; count++; }
  }
  return { amount, count };
}
