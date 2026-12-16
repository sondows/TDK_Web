import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiCostReservations, aiDispatchRequests } from "@/db/schema";
import { classifyAiCallPurpose, type AiCallPurpose } from "@/lib/ai-call-purpose";
import { isDispatchDigest, scopedIdempotencyHash } from "@/lib/ai-dispatch-fingerprint";
import { getAdminCostContext, getCustomerCostContext } from "@/lib/ai-cost-reservation-context";
import { parseModelUsd } from "@/lib/ai-model-policy";
import { parseCacheWriteUsd } from "@/lib/ai-admin-cache-cost";

/** Internal only: subjectHash must come from a verified authorization boundary. */
export async function findAiDispatch(input: { subjectHash: string; idempotencyHash: string; fingerprint: string }) {
  if (!isDispatchDigest(input.fingerprint)) throw new Error("INVALID_DISPATCH");
  const key = scopedIdempotencyHash(input.subjectHash, input.idempotencyHash);
  const [row] = await db.select().from(aiDispatchRequests).where(eq(aiDispatchRequests.idempotencyHash, key));
  if (!row || row.subjectHash !== input.subjectHash) return null;
  if (row.fingerprint !== input.fingerprint) throw new Error("DISPATCH_CONFLICT");
  const [reservation] = await db.select().from(aiCostReservations).where(eq(aiCostReservations.requestId, row.requestId));
  if (!reservation) throw new Error("DISPATCH_INCONSISTENT");
  return { requestId: row.requestId, state: reservation.status === "RELEASED" ? "RELEASED" as const : row.state };
}

/** Internal only. A future caller must authenticate and authorize the subject server-side.
 * This is not permission to call a provider and is deliberately not exposed by an API. */
export async function acquireAiDispatch(input: { requestId: string; subjectHash: string; fingerprint: string; purpose: AiCallPurpose; actorStaffId: number | null }) {
  // There is no production-safe, session-bound caller yet. Never treat a supplied
  // subject hash or staff ID as authority to obtain a real execution right.
  if (process.env.NODE_ENV !== "test") throw new Error("DISPATCH_AUTHORIZATION_NOT_READY");
  const profile = classifyAiCallPurpose(input.purpose);
  if (!profile || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input.requestId) ||
      !isDispatchDigest(input.subjectHash) || !isDispatchDigest(input.fingerprint)) throw new Error("INVALID_DISPATCH");
  return db.transaction(async tx => {
    // Match reservation lock order: policy rows first, then reservation and dispatch.
    // Administrator context must revalidate the authenticated session here.
    const current = profile.area === "CUSTOMER"
      ? await getCustomerCostContext(tx, profile.purpose as "ORDER" | "TRANSLATION")
      : await getAdminCostContext(tx, profile.purpose as "ADMIN_DESCRIPTION_GENERATION" | "ADMIN_TRANSLATION", input.actorStaffId);
    // Release locks budget rows first then reservations. This transaction locks no budget rows.
    const [reservation] = await tx.select().from(aiCostReservations).where(eq(aiCostReservations.requestId, input.requestId)).for("update");
    if (!reservation) throw new Error("DISPATCH_NOT_FOUND_OR_DENIED");
    const [request] = await tx.select().from(aiDispatchRequests).where(eq(aiDispatchRequests.requestId, input.requestId)).for("update");
    if (!request || request.subjectHash !== input.subjectHash || reservation.actorStaffId !== input.actorStaffId ||
        reservation.purpose !== profile.purpose || reservation.area !== profile.area) throw new Error("DISPATCH_NOT_FOUND_OR_DENIED");
    if (request.fingerprint !== input.fingerprint) throw new Error("DISPATCH_CONFLICT");
    if (reservation.status !== "RESERVED") return { acquired: false as const, state: reservation.status };
    if (request.state !== "RESERVED" || reservation.transportState !== "NOT_SENT") return { acquired: false as const, state: request.state };
    if (current.modelId !== reservation.modelId || current.keyGeneration !== reservation.keyGeneration ||
        current.priceVersion !== reservation.priceVersion || current.modelRevision !== reservation.modelRevision ||
        current.outputTokenBound !== reservation.outputTokenBound || parseModelUsd(current.inputUsd) === null ||
        parseModelUsd(current.inputUsd) !== parseModelUsd(reservation.inputUsd) || parseModelUsd(current.outputUsd) === null ||
        parseModelUsd(current.outputUsd) !== parseModelUsd(reservation.outputUsd) ||
        current.cacheStatus !== request.cacheStatus || current.chargesVerified !== true || request.chargesVerified !== 1 ||
        parseModelUsd(current.cachedInputUsd) === null || parseModelUsd(current.cachedInputUsd) !== parseModelUsd(request.cachedInputUsd) ||
        (profile.area === "ADMIN" && (current.cacheWriteCondition !== "STANDARD_30M" || reservation.cacheWriteCondition !== "STANDARD_30M" ||
          parseCacheWriteUsd(current.cacheWrite30mUsd) === null || parseCacheWriteUsd(current.cacheWrite30mUsd) !== parseCacheWriteUsd(reservation.cacheWrite30mUsd)))) {
      throw new Error("DISPATCH_POLICY_CHANGED");
    }
    await tx.update(aiCostReservations).set({ transportState: "UNKNOWN", updatedAt: new Date() })
      .where(and(eq(aiCostReservations.requestId, input.requestId), eq(aiCostReservations.status, "RESERVED"), eq(aiCostReservations.transportState, "NOT_SENT")));
    await tx.update(aiDispatchRequests).set({ state: "DISPATCHING", updatedAt: new Date() }).where(eq(aiDispatchRequests.requestId, input.requestId));
    return { acquired: true as const, state: "DISPATCHING" as const };
  });
}
