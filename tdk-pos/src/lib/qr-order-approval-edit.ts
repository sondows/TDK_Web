export type QrApprovalEdit = {
  baseline: {
    sessionId: number | null;
    visitorAdultCount: number | null;
    visitorChildCount: number | null;
    totalAmount: string;
    people: { origin: "CONFIRMED" | "PENDING" | "UNSPECIFIED"; adult: number | null; child: number | null };
    items: Array<{ qrOrderItemId: number; qty: number }>;
  };
  visitors: { adult: number; child: number } | null;
  quantities: Array<{ qrOrderItemId: number; qty: number }>;
};

export function parseQrApprovalEdit(value: unknown): QrApprovalEdit | null | undefined {
  if (value === undefined) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const edit = value as Partial<QrApprovalEdit>;
  const baseline = edit.baseline;
  if (!baseline || !Array.isArray(baseline.items) || !Array.isArray(edit.quantities) ||
    !["CONFIRMED", "PENDING", "UNSPECIFIED"].includes(baseline.people?.origin) ||
    (baseline.sessionId !== null && (!Number.isSafeInteger(baseline.sessionId) || baseline.sessionId <= 0)) ||
    (baseline.visitorAdultCount !== null && (!Number.isInteger(baseline.visitorAdultCount) || baseline.visitorAdultCount < 0 || baseline.visitorAdultCount > 99)) ||
    (baseline.visitorChildCount !== null && (!Number.isInteger(baseline.visitorChildCount) || baseline.visitorChildCount < 0 || baseline.visitorChildCount > 99)) ||
    typeof baseline.totalAmount !== "string" ||
    (baseline.people.adult !== null && (!Number.isInteger(baseline.people.adult) || baseline.people.adult < 0 || baseline.people.adult > 99)) ||
    (baseline.people.child !== null && (!Number.isInteger(baseline.people.child) || baseline.people.child < 0 || baseline.people.child > 99)) ||
    (edit.visitors !== null && (!edit.visitors || !Number.isInteger(edit.visitors.adult) || edit.visitors.adult < 0 || edit.visitors.adult > 99 ||
      !Number.isInteger(edit.visitors.child) || edit.visitors.child < 0 || edit.visitors.child > 99))) return undefined;
  const validBaseline = baseline as QrApprovalEdit["baseline"];
  const quantities = edit.quantities as QrApprovalEdit["quantities"];
  const validRows = (rows: Array<{ qrOrderItemId: number; qty: number }>, allowZero: boolean) => rows.every(row =>
    row && Number.isSafeInteger(row.qrOrderItemId) && row.qrOrderItemId > 0 && Number.isInteger(row.qty) &&
    row.qty >= (allowZero ? 0 : 1) && row.qty <= 99) && new Set(rows.map(row => row.qrOrderItemId)).size === rows.length;
  if (!validRows(validBaseline.items, false) || !validRows(quantities, true) ||
    (validBaseline.people.adult === null) !== (validBaseline.people.child === null) ||
    validBaseline.items.length !== quantities.length || validBaseline.items.some(item =>
      !quantities.some(row => row.qrOrderItemId === item.qrOrderItemId))) return undefined;
  return edit as QrApprovalEdit;
}

export function qrApprovalBaselineMatches(edit: QrApprovalEdit, current: {
  sessionId: number | null;
  visitorAdultCount: number | null;
  visitorChildCount: number | null;
  totalAmount: string;
  items: Array<{ qrOrderItemId: number; qty: number }>;
}) {
  const baseline = edit.baseline;
  return baseline.sessionId === current.sessionId && baseline.visitorAdultCount === current.visitorAdultCount &&
    baseline.visitorChildCount === current.visitorChildCount && baseline.totalAmount === current.totalAmount &&
    baseline.items.length === current.items.length && current.items.every(item =>
      baseline.items.some(row => row.qrOrderItemId === item.qrOrderItemId && row.qty === item.qty));
}

export function hasPositiveQrApprovalQuantity(edit: QrApprovalEdit) {
  return edit.quantities.some(row => row.qty > 0);
}

export function parseQrApprovalPreviewQuantities(raw: string | null, items: readonly { qrOrderItemId: number; qty: number }[]) {
  if (raw === null) return items;
  if (raw.length > 8192) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const values = parsed as Record<string, unknown>;
  const ids = items.map(item => item.qrOrderItemId);
  if (Object.keys(values).length !== ids.length || ids.some(id => !Object.hasOwn(values, String(id)))) return null;
  const quantities = new Map<number, number>();
  for (const [id, value] of Object.entries(values)) {
    const itemId = Number(id);
    if (!ids.includes(itemId) || !Number.isInteger(value) || Number(value) < 0 || Number(value) > 99) return null;
    quantities.set(itemId, Number(value));
  }
  return items.map(item => ({ ...item, qty: quantities.get(item.qrOrderItemId)! }));
}

/** The stored unit price includes per-serving options; the remainder is a fixed addon amount. */
export function qrApprovalEstimatedLineAmount(item: { qty: number; unitPrice: string; totalAmount: string }, nextQty: number) {
  if (nextQty === 0) return 0;
  const unitCents = Math.round(Number(item.unitPrice) * 100);
  const originalCents = Math.round(Number(item.totalAmount) * 100);
  return (unitCents * nextQty + originalCents - unitCents * item.qty) / 100;
}
