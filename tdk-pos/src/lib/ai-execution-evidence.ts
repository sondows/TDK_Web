import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { aiCostReservations, aiDispatchRequests } from "@/db/schema";
import { dispatchBinding } from "@/lib/ai-dispatch-fingerprint";
import { actualCostNanoUsd } from "@/lib/ai-cost-settlement-model";
import type { AiCallPurpose } from "@/lib/ai-call-purpose";
import { actualApprovedCacheCost } from "@/lib/ai-admin-cache-cost";

export type ExecutionIdentity = { requestId: string; purpose: AiCallPurpose; actorStaffId: number | null; inputTokenBound: number; subjectHash: string; idempotencyHash: string; requestDigest: string };
export type ExecutionUsage = { inputTokens: number; cachedInputTokens: number; outputTokens: number; reasoningTokens: number | null; totalTokens: number | null; cacheWrite30mTokens?: number; cacheWrite12hTokens?: number };
export type ExecutionEvidence = { responseId: string; responseModel: string; usage: ExecutionUsage | null };
export const evidenceHash = (e: ExecutionEvidence) => createHash("sha256").update(JSON.stringify([e.responseId, e.responseModel, e.usage?.inputTokens, e.usage?.cachedInputTokens, e.usage?.outputTokens, e.usage?.reasoningTokens, e.usage?.totalTokens,
  ...(e.usage?.cacheWrite30mTokens !== undefined || e.usage?.cacheWrite12hTokens !== undefined ? [e.usage?.cacheWrite30mTokens ?? null, e.usage?.cacheWrite12hTokens ?? null] : [])])).digest("hex");

/** Authentication and full provider payload construction are future caller responsibilities. */
export async function readAiExecution(identity: ExecutionIdentity) {
  const [r] = await db.select().from(aiCostReservations).where(eq(aiCostReservations.requestId, identity.requestId));
  if (!r) return null;
  const [d] = await db.select().from(aiDispatchRequests).where(eq(aiDispatchRequests.requestId, identity.requestId));
  if (!d || r.actorStaffId !== identity.actorStaffId || r.purpose !== identity.purpose || r.inputTokenBound !== identity.inputTokenBound || d.subjectHash !== identity.subjectHash) throw new Error("EXECUTION_NOT_FOUND_OR_DENIED");
  const binding = dispatchBinding({ subjectHash: identity.subjectHash, idempotencyHash: identity.idempotencyHash, requestDigest: identity.requestDigest, purpose: r.purpose, modelId: r.modelId, priceVersion: r.priceVersion, inputTokenBound: r.inputTokenBound, outputTokenBound: r.outputTokenBound });
  if (binding.fingerprint !== d.fingerprint || binding.idempotencyHash !== d.idempotencyHash) throw new Error("EXECUTION_CONFLICT");
  if ((r.status === "SETTLED") !== (d.state === "SETTLED")) throw new Error("EXECUTION_INCONSISTENT");
  const usage = d.inputTokens === null || d.cachedInputTokens === null || d.outputTokens === null ? null : { inputTokens: d.inputTokens, cachedInputTokens: d.cachedInputTokens, outputTokens: d.outputTokens, reasoningTokens: d.reasoningTokens, totalTokens: d.totalTokens,
    ...(d.cacheWrite30mTokens != null && d.cacheWrite12hTokens != null ? { cacheWrite30mTokens: d.cacheWrite30mTokens, cacheWrite12hTokens: d.cacheWrite12hTokens } : {}) };
  return { fingerprint: d.fingerprint, modelId: r.modelId, outputTokenBound: r.outputTokenBound, state: r.status === "RELEASED" ? "RELEASED" as const : d.state, actualNanoUsd: d.actualNanoUsd,
    evidence: d.responseId && d.responseModel && usage ? { responseId: d.responseId, responseModel: d.responseModel, usage } : null };
}

export async function markAiExecutionUnknown(identity: ExecutionIdentity, fingerprint: string) {
  if (process.env.NODE_ENV !== "test") throw new Error("MOCK_EXECUTION_DISABLED");
  return db.transaction(async tx => {
    const [r] = await tx.select().from(aiCostReservations).where(eq(aiCostReservations.requestId, identity.requestId)).for("update");
    const [d] = await tx.select().from(aiDispatchRequests).where(eq(aiDispatchRequests.requestId, identity.requestId)).for("update");
    if (!r || !d || r.actorStaffId !== identity.actorStaffId || r.purpose !== identity.purpose || d.subjectHash !== identity.subjectHash || d.fingerprint !== fingerprint) throw new Error("EXECUTION_NOT_FOUND_OR_DENIED");
    if (r.status !== "RESERVED" || r.transportState !== "UNKNOWN" || d.state !== "DISPATCHING") throw new Error("EVIDENCE_STATE_INVALID");
    await tx.update(aiDispatchRequests).set({ state: "UNKNOWN", uncertaintyCode: "TRANSPORT_UNCONFIRMED", updatedAt: new Date() }).where(eq(aiDispatchRequests.requestId, identity.requestId));
  });
}

/** Persists only metadata and token usage, not generated text or credentials. */
export async function saveAiEvidence(identity: ExecutionIdentity, fingerprint: string, evidence: ExecutionEvidence) {
  if (process.env.NODE_ENV !== "test") throw new Error("MOCK_EXECUTION_DISABLED");
  if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(evidence.responseId) || !/^[A-Za-z0-9_.:-]{1,160}$/.test(evidence.responseModel)) throw new Error("INVALID_EVIDENCE");
  return db.transaction(async tx => {
    const [r] = await tx.select().from(aiCostReservations).where(eq(aiCostReservations.requestId, identity.requestId)).for("update");
    const [d] = await tx.select().from(aiDispatchRequests).where(eq(aiDispatchRequests.requestId, identity.requestId)).for("update");
    if (!r || !d || r.actorStaffId !== identity.actorStaffId || r.purpose !== identity.purpose || d.subjectHash !== identity.subjectHash || d.fingerprint !== fingerprint) throw new Error("EXECUTION_NOT_FOUND_OR_DENIED");
    if (r.status !== "RESERVED" || r.transportState !== "UNKNOWN" || d.state !== "DISPATCHING") throw new Error("EVIDENCE_STATE_INVALID");
    let valid = false;
    try {
      if (!evidence.usage || evidence.responseModel !== r.modelId || d.chargesVerified !== 1 || d.cacheStatus !== "PRICED" || d.cachedInputUsd === null) throw new Error("UNVERIFIED");
      if (r.area === "ADMIN") {
        if (!r.cacheWrite30mUsd || r.cacheWriteCondition !== "STANDARD_30M") throw new Error("UNVERIFIED");
        actualApprovedCacheCost({ inputUsd:r.inputUsd,cachedInputUsd:d.cachedInputUsd,cacheWrite30mUsd:r.cacheWrite30mUsd,outputUsd:r.outputUsd,condition:r.cacheWriteCondition,
          inputTokens:evidence.usage.inputTokens,cachedTokens:evidence.usage.cachedInputTokens,write30mTokens:evidence.usage.cacheWrite30mTokens!,write12hTokens:evidence.usage.cacheWrite12hTokens!,outputTokens:evidence.usage.outputTokens,reasoningTokens:evidence.usage.reasoningTokens,totalTokens:evidence.usage.totalTokens });
      } else actualCostNanoUsd({ priceVersion: r.priceVersion, inputUsd: r.inputUsd, outputUsd: r.outputUsd, cachedInputUsd: d.cachedInputUsd, ...evidence.usage, additionalChargesExcluded: true });
      valid = true;
    } catch { /* Persist uncertainty; never infer zero usage. */ }
    const now = new Date();
    if (!valid || !evidence.usage) {
      await tx.update(aiDispatchRequests).set({ state: "UNKNOWN", responseId: evidence.responseId, responseModel: evidence.responseModel, receivedAt: now, uncertaintyCode: "USAGE_OR_PRICE_UNVERIFIED", updatedAt: now }).where(eq(aiDispatchRequests.requestId, identity.requestId));
      return { state: "UNKNOWN" as const };
    }
    await tx.update(aiDispatchRequests).set({ state: "RESPONSE_RECEIVED", responseId: evidence.responseId, responseModel: evidence.responseModel, receivedAt: now, ...evidence.usage, settlementFingerprint: evidenceHash(evidence), uncertaintyCode: null, updatedAt: now }).where(eq(aiDispatchRequests.requestId, identity.requestId));
    return { state: "RESPONSE_RECEIVED" as const };
  });
}
