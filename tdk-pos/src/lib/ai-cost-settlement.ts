import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiBudgetPeriods, aiCostReservations, aiDispatchRequests } from "@/db/schema";
import { lockedBudget, assertReservationTotals, transientDbLock } from "@/lib/ai-cost-reservation";
import { actualCostNanoUsd } from "@/lib/ai-cost-settlement-model";
import { isDispatchDigest } from "@/lib/ai-dispatch-fingerprint";
import { actualApprovedCacheCost } from "@/lib/ai-admin-cache-cost";
import { evidenceHash, type ExecutionUsage } from "@/lib/ai-execution-evidence";

type Usage = ExecutionUsage;
const amount = (s: string) => { if (!/^(?:0|[1-9]\d{0,29})$/.test(s)) throw new Error("CORRUPT_TOTAL"); return BigInt(s); };
const identifier = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_.:-]{1,80}$/.test(s);

/** Internal only: future caller must verify provenance and authorization; never expose as a client API. */
export async function settleAiCost(input: { requestId: string; subjectHash: string; fingerprint: string; responseId: string; responseModel: string; usage: Usage | null }) {
  if (!identifier(input.requestId) || !identifier(input.responseId) || typeof input.responseModel !== "string" || !/^[A-Za-z0-9_.:-]{1,160}$/.test(input.responseModel) || !isDispatchDigest(input.subjectHash) || !isDispatchDigest(input.fingerprint)) throw new Error("INVALID_SETTLEMENT");
  const settle=() => db.transaction(async tx => {
    const [hint] = await tx.select().from(aiCostReservations).where(eq(aiCostReservations.requestId, input.requestId));
    if (!hint || (hint.area !== "ADMIN" && hint.area !== "CUSTOMER")) throw new Error("SETTLEMENT_NOT_FOUND_OR_DENIED");
    const global = await lockedBudget(tx, hint.periodKey, "GLOBAL"), area = await lockedBudget(tx, hint.periodKey, hint.area);
    await assertReservationTotals(tx, hint.periodKey, global.reservedNanoUsd, hint.area, area.reservedNanoUsd);
    const [reservation] = await tx.select().from(aiCostReservations).where(eq(aiCostReservations.requestId, input.requestId)).for("update");
    const [request] = await tx.select().from(aiDispatchRequests).where(eq(aiDispatchRequests.requestId, input.requestId)).for("update");
    if (!reservation || !request || reservation.periodKey !== hint.periodKey || reservation.area !== hint.area || request.subjectHash !== input.subjectHash) throw new Error("SETTLEMENT_NOT_FOUND_OR_DENIED");
    if (request.fingerprint !== input.fingerprint) throw new Error("SETTLEMENT_CONFLICT");
    const resultHash = evidenceHash({ responseId: input.responseId, responseModel: input.responseModel, usage: input.usage });
    if (reservation.status === "SETTLED" && request.state === "SETTLED") {
      if (request.settlementFingerprint !== resultHash) throw new Error("SETTLEMENT_CONFLICT");
      return { status: "SETTLED" as const, duplicate: true, actualNanoUsd: request.actualNanoUsd, overrun: request.reservationOverrun === 1 };
    }
    if (request.state === "RESPONSE_RECEIVED" && request.settlementFingerprint !== resultHash) throw new Error("SETTLEMENT_CONFLICT");
    if (request.state === "UNKNOWN" && (request.responseId && request.responseId !== input.responseId || request.responseModel && request.responseModel !== input.responseModel)) throw new Error("SETTLEMENT_CONFLICT");
    if (reservation.status !== "RESERVED" || reservation.transportState !== "UNKNOWN" || !["DISPATCHING", "UNKNOWN", "RESPONSE_RECEIVED"].includes(request.state)) throw new Error("SETTLEMENT_STATE_INVALID");
    let cost: string;
    try {
      if (!input.usage || input.responseModel !== reservation.modelId || request.chargesVerified !== 1 || request.cacheStatus !== "PRICED" || request.cachedInputUsd === null) throw new Error("COST_UNVERIFIABLE");
      if (reservation.area === "ADMIN") {
        if (!reservation.cacheWrite30mUsd || reservation.cacheWriteCondition !== "STANDARD_30M" || request.state !== "RESPONSE_RECEIVED" ||
            request.cacheWrite30mTokens == null || request.cacheWrite12hTokens == null || request.cacheWrite30mTokens !== input.usage.cacheWrite30mTokens || request.cacheWrite12hTokens !== input.usage.cacheWrite12hTokens) throw new Error("COST_UNVERIFIABLE");
        cost = actualApprovedCacheCost({ inputUsd:reservation.inputUsd,cachedInputUsd:request.cachedInputUsd,cacheWrite30mUsd:reservation.cacheWrite30mUsd,outputUsd:reservation.outputUsd,condition:reservation.cacheWriteCondition,
          inputTokens:input.usage.inputTokens,cachedTokens:input.usage.cachedInputTokens,write30mTokens:request.cacheWrite30mTokens,write12hTokens:request.cacheWrite12hTokens,outputTokens:input.usage.outputTokens,reasoningTokens:input.usage.reasoningTokens,totalTokens:input.usage.totalTokens });
      } else cost = actualCostNanoUsd({ priceVersion: reservation.priceVersion, inputUsd: reservation.inputUsd, outputUsd: reservation.outputUsd, cachedInputUsd: request.cachedInputUsd, ...input.usage, additionalChargesExcluded: true });
    } catch {
      await tx.update(aiDispatchRequests).set({ state: "UNKNOWN", uncertaintyCode: "USAGE_OR_PRICE_UNVERIFIED", updatedAt: new Date() }).where(eq(aiDispatchRequests.requestId, input.requestId));
      return { status: "UNKNOWN" as const, duplicate: false, actualNanoUsd: null, overrun: false };
    }
    const used = amount(cost), reserved = amount(reservation.maxNanoUsd), overrun = used > reserved;
    for (const row of [global, area]) {
      const nextReserved = amount(row.reservedNanoUsd) - reserved, nextSpent = amount(row.spentNanoUsd) + used;
      if (nextReserved < BigInt(0) || nextSpent >= BigInt(10) ** BigInt(30) || !Number.isSafeInteger(row.revision + 1)) throw new Error("CORRUPT_TOTAL");
      await tx.update(aiBudgetPeriods).set({ reservedNanoUsd: nextReserved.toString(), spentNanoUsd: nextSpent.toString(), revision: row.revision + 1, updatedAt: new Date() }).where(and(eq(aiBudgetPeriods.periodKey, reservation.periodKey), eq(aiBudgetPeriods.area, row.area)));
    }
    await tx.update(aiCostReservations).set({ status: "SETTLED", transportState: "SENT", updatedAt: new Date() }).where(eq(aiCostReservations.requestId, input.requestId));
    await tx.update(aiDispatchRequests).set({ state: "SETTLED", responseId: input.responseId, responseModel: input.responseModel, inputTokens: input.usage!.inputTokens, cachedInputTokens: input.usage!.cachedInputTokens, outputTokens: input.usage!.outputTokens, reasoningTokens: input.usage!.reasoningTokens, totalTokens: input.usage!.totalTokens, receivedAt: new Date(), actualNanoUsd: cost, settlementFingerprint: resultHash, reservationOverrun: overrun ? 1 : 0, settledAt: new Date(), uncertaintyCode: null, updatedAt: new Date() }).where(eq(aiDispatchRequests.requestId, input.requestId));
    return { status: "SETTLED" as const, duplicate: false, actualNanoUsd: cost, overrun };
  });
  for (let attempt=0;;attempt++) {
    try { return await settle(); }
    catch(error) { if(attempt>=2 || !transientDbLock(error)) throw error; }
  }
}
