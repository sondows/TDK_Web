type PendingSubmission = { sessionId: number; payload: string; requestId: string };

/** Retain the request ID until the server confirms the same cart. */
export function orderSubmission<T>(pending: { current: PendingSubmission | null }, sessionId: number, items: T[]) {
  const payload = JSON.stringify(items);
  if (pending.current?.sessionId !== sessionId || pending.current.payload !== payload) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const requestId = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    pending.current = { sessionId, payload, requestId };
  }
  return JSON.stringify({ requestId: pending.current.requestId, items });
}

export type OrderSubmission = PendingSubmission;
