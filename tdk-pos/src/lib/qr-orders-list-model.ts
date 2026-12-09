export type QrOrderTableListItem = {
  tableId: number;
  tableNo: string;
  issuedAt: string;
  adultCount: number | null;
  babyCount: number | null;
  peopleOrigin?: "CONFIRMED" | "PENDING" | "UNSPECIFIED";
  hasActiveQrToken: boolean;
  hasPendingQrOrder: boolean;
  hasQrOrderHistory?: boolean;
};

export function sortQrOrderTables(items: QrOrderTableListItem[]) {
  return items.filter(item => item.hasActiveQrToken || item.hasPendingQrOrder).slice().sort((a, b) =>
    a.issuedAt.localeCompare(b.issuedAt, "en") || a.tableId - b.tableId);
}

export function qrOrderPeopleLabel(adultCount: number | null, babyCount: number | null) {
  if (adultCount == null || babyCount == null) return "인원 미입력";
  return [adultCount > 0 ? `성인 ${adultCount}` : null, babyCount > 0 ? `아동 ${babyCount}` : null]
    .filter((label): label is string => label !== null).join(" · ");
}

export function qrPendingOrderTotals(orders: Array<{ tableId: number; totalAmount: string | number }>) {
  const totals = new Map<number, number>();
  for (const order of orders) {
    const amount = Number(order.totalAmount);
    if (!Number.isFinite(amount) || amount < 0) continue;
    totals.set(order.tableId, (totals.get(order.tableId) ?? 0) + amount);
  }
  return totals;
}

export function qrOrderPeople(confirmed: { adult: number; child: number; source: string | null } | null,
  pending: { adult: number | null; child: number | null }) {
  if (confirmed && (confirmed.source === "STAFF" || confirmed.source === "QR" ||
    (confirmed.source === null && (confirmed.adult > 0 || confirmed.child > 0)))) return { adult: confirmed.adult, child: confirmed.child, source: confirmed.source, origin: "CONFIRMED" as const };
  if (pending.adult !== null && pending.child !== null) return { ...pending, origin: "PENDING" as const };
  return { adult: null, child: null, origin: "UNSPECIFIED" as const };
}

export function qrOrderIssuedTimeLabel(issuedAt: string) {
  const time = issuedAt.slice(11, 16);
  return /^\d{2}:\d{2}$/.test(time) ? time : "--:--";
}
