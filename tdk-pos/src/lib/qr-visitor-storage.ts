/** NULL on legacy visits means the origin is unknown; it must not be treated as UNSET. */
export type PeopleCountSource = "UNSET" | "STAFF" | "QR" | null;
export type QrVisitorCounts = { visitorAdultCount: number | null; visitorChildCount: number | null };

/** Validates the paired database representation without conflating zero and NULL. */
export function isQrVisitorCounts(value: QrVisitorCounts): boolean {
  const { visitorAdultCount: adult, visitorChildCount: child } = value;
  if (adult === null || child === null) return adult === null && child === null;
  return [adult, child].every(n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff);
}

/** Omitted is a legacy request; explicit input must contain two bounded counts. */
export function parseQrVisitorCounts(input: unknown): QrVisitorCounts | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const candidate = input as Record<string, unknown>;
  const adult = candidate.visitorAdultCount, child = candidate.visitorChildCount;
  if (typeof adult !== "number" || typeof child !== "number" || !isQrVisitorCounts({ visitorAdultCount: adult, visitorChildCount: child }) || adult > 99 || child > 99 || adult + child === 0) return null;
  return { visitorAdultCount: adult, visitorChildCount: child };
}
