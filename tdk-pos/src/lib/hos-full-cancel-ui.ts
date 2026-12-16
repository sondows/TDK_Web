export type HosFullCancelTarget = { tableId: number; tableNo: string; sessionId: number; orderSnapshot: string };

export function captureHosFullCancelTarget(detail: {
  table: { tableId: number; tableNo: string };
  session: { sessionId: number } | null;
  orderSnapshot: string;
}): HosFullCancelTarget | null {
  if (!detail.session || !Number.isSafeInteger(detail.table.tableId) || detail.table.tableId <= 0 ||
    !Number.isSafeInteger(detail.session.sessionId) || detail.session.sessionId <= 0 || !/^[0-9a-f]{64}$/.test(detail.orderSnapshot ?? "")) return null;
  return { tableId: detail.table.tableId, tableNo: detail.table.tableNo, sessionId: detail.session.sessionId, orderSnapshot: detail.orderSnapshot };
}

export function isHosFullCancelTargetCurrent(target: HosFullCancelTarget, tableId: number | null, sessionId: number | undefined) {
  return target.tableId === tableId && target.sessionId === sessionId;
}
