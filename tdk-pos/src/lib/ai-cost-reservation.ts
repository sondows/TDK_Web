import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiBudgetPeriods, aiCostReservations, aiDispatchRequests } from "@/db/schema";
import { classifyAiCallPurpose, type AiCallPurpose } from "@/lib/ai-call-purpose";
import { checkBudgetReservation, checkDailyBudgetReservation, maximumCostNanoUsd, seoulBudgetDay } from "@/lib/ai-cost-reservation-model";
import { assertNoOtherMonthOpenReservationsForUpdate, ensureAiDailyOriginForUpdate, getAiDailyBudgetForUpdate, getAiDailyCostInTransaction, invalidateAiDailyOriginForUpdate } from "@/lib/ai-daily-cost";
import { getAdminCostContext, getCustomerCostContext } from "@/lib/ai-cost-reservation-context";
import { currentAiBudgetPeriod } from "@/lib/ai-budget-clock";
import { parseModelUsd } from "@/lib/ai-model-policy";
import { dispatchBinding } from "@/lib/ai-dispatch-fingerprint";
import { maximumApprovedCacheCost, parseCacheWriteUsd } from "@/lib/ai-admin-cache-cost";
import { ADMIN_AI_INPUT_TOKEN_LIMIT, ADMIN_AI_OUTPUT_TOKEN_LIMIT } from "@/lib/admin-ai-settings-model";

export class AiReservationError extends Error {}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const reject = (reason: string): never => { throw new AiReservationError(reason); };
const numeric = (value: string) => { if (!/^(?:0|[1-9]\d{0,29})$/.test(value)) return reject("CORRUPT_TOTAL"); return BigInt(value); };
function tableMissing(error: unknown): boolean {
  for (let current = error, depth = 0; current && typeof current === "object" && depth < 5; depth++) {
    const item = current as { code?: unknown; errno?: unknown; cause?: unknown };
    if (item.code === "ER_NO_SUCH_TABLE" || item.errno === 1146) return true;
    current = item.cause;
  }
  return false;
}
export function transientDbLock(error: unknown): boolean {
  for (let current=error,depth=0;current && typeof current==="object" && depth<6;depth++) {
    const item=current as {code?:unknown;errno?:unknown;cause?:unknown};
    if (item.code==="ER_LOCK_DEADLOCK" || item.code==="ER_LOCK_WAIT_TIMEOUT" || item.errno===1213 || item.errno===1205) return true;
    current=item.cause;
  }
  return false;
}

export async function lockedBudget(tx: Tx, periodKey: string, area: "GLOBAL" | "ADMIN" | "CUSTOMER") {
  const [row] = await tx.select().from(aiBudgetPeriods).where(and(eq(aiBudgetPeriods.periodKey, periodKey), eq(aiBudgetPeriods.area, area))).for("update");
  if (!row) return reject("BUDGET_UNCONFIGURED");
  return row;
}

export async function assertReservationTotals(tx: Tx, periodKey: string, globalReserved: string, area: "ADMIN" | "CUSTOMER", areaReserved: string) {
  // Locking reads observe current committed rows even after an earlier snapshot read.
  const rows = await tx.select({ area: aiCostReservations.area, amount: aiCostReservations.maxNanoUsd }).from(aiCostReservations)
    .where(and(eq(aiCostReservations.periodKey, periodKey), eq(aiCostReservations.status, "RESERVED"))).for("update");
  let globalTotal = BigInt(0), areaTotal = BigInt(0);
  for (const row of rows) {
    const amount = numeric(row.amount);
    globalTotal += amount;
    if (row.area === area) areaTotal += amount;
  }
  if (globalTotal !== numeric(globalReserved) || areaTotal !== numeric(areaReserved)) return reject("RESERVATION_TOTAL_MISMATCH");
}

/**
 * Internal only: request ID and input bound MUST be server-generated and certified
 * against the complete serialized request. This service never transmits to a provider.
 * Administrator purposes require the server-authenticated administrator context.
 */
export async function reserveAiCost(input: { requestId: string; purpose: AiCallPurpose; inputTokenBound: number; actorStaffId: number | null; dispatch?: { subjectHash: string; idempotencyHash: string; requestDigest: string } }) {
  const profile = classifyAiCallPurpose(input.purpose);
  if (!profile || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input.requestId) ||
      !(input.actorStaffId === null || Number.isSafeInteger(input.actorStaffId) && input.actorStaffId > 0)) return reject("INVALID_REQUEST");
  const purpose = profile.purpose;
  const periodKey = currentAiBudgetPeriod();
  const dayKey = seoulBudgetDay(new Date()).periodKey;
  const reserve=() => db.transaction(async tx => {
    const context = purpose === "ORDER" || purpose === "TRANSLATION" ? await getCustomerCostContext(tx, purpose) : await getAdminCostContext(tx, purpose, input.actorStaffId);
    const { modelId, outputTokenBound, keyGeneration, priceVersion, modelRevision, inputUsd, outputUsd } = context;
    if (profile.area === "ADMIN" && (parseCacheWriteUsd(context.cacheWrite30mUsd) === null || context.cacheWriteCondition !== "STANDARD_30M" || !context.cachedInputUsd)) return reject("CACHE_WRITE_APPROVAL_UNAVAILABLE");
    if (profile.area === "ADMIN" && (input.inputTokenBound > ADMIN_AI_INPUT_TOKEN_LIMIT || outputTokenBound > ADMIN_AI_OUTPUT_TOKEN_LIMIT)) return reject("TOKEN_LIMIT_EXCEEDED");
    const binding = input.dispatch ? dispatchBinding({ ...input.dispatch, purpose, modelId, priceVersion, inputTokenBound: input.inputTokenBound, outputTokenBound }) : null;
    const maxNanoUsd = profile.area === "ADMIN" ? maximumApprovedCacheCost({ inputUsd, cachedInputUsd: context.cachedInputUsd!, cacheWrite30mUsd: context.cacheWrite30mUsd!, outputUsd,
      inputTokens: input.inputTokenBound, outputTokens: outputTokenBound, condition: context.cacheWriteCondition! }) : maximumCostNanoUsd({ priceVersion, inputUsd, outputUsd,
      inputTokenBound: input.inputTokenBound, outputTokenBound, boundedChargesVerified: true });
    const global = await lockedBudget(tx, periodKey, "GLOBAL");
    const area = await lockedBudget(tx, periodKey, profile.area);
    await assertReservationTotals(tx, periodKey, global.reservedNanoUsd, profile.area, area.reservedNanoUsd);
    const [existing] = await tx.select().from(aiCostReservations).where(eq(aiCostReservations.requestId, input.requestId)).for("update");
    if (existing) {
      if (existing.purpose !== purpose || existing.area !== profile.area || existing.periodKey !== periodKey || existing.modelId !== modelId ||
          existing.priceVersion !== priceVersion || existing.modelRevision !== modelRevision || existing.keyGeneration !== keyGeneration ||
          parseModelUsd(existing.inputUsd) !== parseModelUsd(inputUsd) || parseModelUsd(existing.outputUsd) !== parseModelUsd(outputUsd) ||
          (profile.area === "ADMIN" && (parseCacheWriteUsd(existing.cacheWrite30mUsd) !== parseCacheWriteUsd(context.cacheWrite30mUsd) || existing.cacheWriteCondition !== context.cacheWriteCondition)) ||
          existing.inputTokenBound !== input.inputTokenBound || existing.outputTokenBound !== outputTokenBound || existing.maxNanoUsd !== maxNanoUsd || existing.actorStaffId !== input.actorStaffId) return reject("REQUEST_ID_CONFLICT");
      if (binding) {
        const [dispatch] = await tx.select().from(aiDispatchRequests).where(eq(aiDispatchRequests.requestId, input.requestId)).for("update");
        if (!dispatch || dispatch.subjectHash !== binding.subjectHash || dispatch.idempotencyHash !== binding.idempotencyHash || dispatch.fingerprint !== binding.fingerprint) return reject("REQUEST_ID_CONFLICT");
      }
      return { requestId: existing.requestId, status: existing.status, periodKey, maxNanoUsd, duplicate: true };
    }
    // Lock older reservations before dispatch rows, matching settlement's order.
    try { await assertNoOtherMonthOpenReservationsForUpdate(tx,periodKey); }
    catch(error) {
      if(transientDbLock(error)) throw error;
      if(error instanceof Error && error.message==="PRIOR_PERIOD_RESERVATION_UNSETTLED") return reject("PRIOR_PERIOD_RESERVATION_UNSETTLED");
      return reject("DAILY_BUDGET_UNAVAILABLE");
    }
    // Any unresolved reservation overrun is a global safety stop, including later months.
    try {
      const [overrun] = await tx.select().from(aiDispatchRequests).where(eq(aiDispatchRequests.reservationOverrun, 1)).for("update");
      if (overrun) return reject("COST_OVERRUN_REVIEW_REQUIRED");
    } catch (error) {
      if (!tableMissing(error)) throw error;
    }
    const result = checkBudgetReservation(global, area, maxNanoUsd);
    if (result !== "OK") return reject(result === "LIMIT" ? "BUDGET_LIMIT" : "BUDGET_UNCONFIGURED");
    if (currentAiBudgetPeriod() !== periodKey || seoulBudgetDay(new Date()).periodKey !== dayKey) return reject("BUDGET_PERIOD_CHANGED");
    let dayOffset: number | null = null;
    try {
      const dailySetting=await getAiDailyBudgetForUpdate(tx);
      if (dailySetting.budget !== null) {
        // Locking reads are essential under REPEATABLE READ after earlier policy reads.
        const daily=await getAiDailyCostInTransaction(tx,new Date(),true);
        if (daily.periodKey !== dayKey || daily.budget !== dailySetting.budget) return reject("BUDGET_PERIOD_CHANGED");
        await ensureAiDailyOriginForUpdate(tx,periodKey,daily.databaseOffsetMinutes);
        const check=checkDailyBudgetReservation(daily.budget,daily.spent,daily.reserved,maxNanoUsd);
        if(check !== "OK") return reject(check === "LIMIT" ? "DAILY_BUDGET_LIMIT" : "DAILY_BUDGET_UNAVAILABLE");
        dayOffset=daily.databaseOffsetMinutes;
      } else await invalidateAiDailyOriginForUpdate(tx);
    } catch(error) {
      if(transientDbLock(error)) throw error;
      if(error instanceof AiReservationError) throw error;
      if(error instanceof Error && error.message==="DAILY_COST_ORIGIN_UNCONFIRMED") return reject("DAILY_COST_ORIGIN_UNCONFIRMED");
      if(error instanceof Error && error.message==="PRIOR_PERIOD_RESERVATION_UNSETTLED") return reject("PRIOR_PERIOD_RESERVATION_UNSETTLED");
      return reject("DAILY_BUDGET_UNAVAILABLE");
    }
    if (currentAiBudgetPeriod() !== periodKey || seoulBudgetDay(new Date()).periodKey !== dayKey) return reject("BUDGET_PERIOD_CHANGED");
    await tx.insert(aiCostReservations).values({ requestId: input.requestId, purpose, area: profile.area, periodKey, modelId,
      priceVersion, modelRevision, keyGeneration, inputUsd, outputUsd, cacheWrite30mUsd: profile.area === "ADMIN" ? context.cacheWrite30mUsd : null, cacheWriteCondition: profile.area === "ADMIN" ? context.cacheWriteCondition : null,
      inputTokenBound: input.inputTokenBound, outputTokenBound, maxNanoUsd, actorStaffId: input.actorStaffId });
    if (dayOffset !== null) {
      // The DB clock determines created_at. Roll back if it crossed midnight or differs from the application clock.
      const [created]=await tx.select({day:sql<string>`DATE_FORMAT(DATE_ADD(${aiCostReservations.createdAt}, INTERVAL ${540-dayOffset} MINUTE), '%Y-%m-%d')`})
        .from(aiCostReservations).where(eq(aiCostReservations.requestId,input.requestId)).for("update");
      if (!created || created.day !== dayKey) return reject("BUDGET_PERIOD_CHANGED");
    }
    if (binding) await tx.insert(aiDispatchRequests).values({ requestId: input.requestId, ...binding, cachedInputUsd: context.cachedInputUsd ?? null, cacheStatus: context.cacheStatus ?? null, chargesVerified: context.chargesVerified === true ? 1 : null });
    for (const row of [global, area]) {
      const next = numeric(row.reservedNanoUsd) + numeric(maxNanoUsd);
      if (next >= BigInt(10) ** BigInt(30) || !Number.isSafeInteger(row.revision + 1)) return reject("TOTAL_OVERFLOW");
      await tx.update(aiBudgetPeriods).set({ reservedNanoUsd: next.toString(), revision: row.revision + 1, updatedAt: new Date() })
        .where(and(eq(aiBudgetPeriods.periodKey, periodKey), eq(aiBudgetPeriods.area, row.area)));
    }
    return { requestId: input.requestId, status: "RESERVED" as const, periodKey, maxNanoUsd, duplicate: false };
  });
  // Transactions end before retrying; no provider request has been sent.
  for (let attempt=0;;attempt++) {
    try { return await reserve(); }
    catch(error) { if(attempt>=2 || !transientDbLock(error)) throw error; }
  }
}

/** Release only an explicitly not-sent reservation; unknown/sent costs stay reserved. */
export async function releaseAiCost(requestId: string) {
  if (typeof requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId)) return reject("INVALID_REQUEST");
  const release=() => db.transaction(async tx => {
    const [hint] = await tx.select().from(aiCostReservations).where(eq(aiCostReservations.requestId, requestId));
    if (!hint || (hint.area !== "ADMIN" && hint.area !== "CUSTOMER")) return reject("RESERVATION_NOT_FOUND");
    const global = await lockedBudget(tx, hint.periodKey, "GLOBAL");
    const area = await lockedBudget(tx, hint.periodKey, hint.area);
    await assertReservationTotals(tx, hint.periodKey, global.reservedNanoUsd, hint.area, area.reservedNanoUsd);
    const [row] = await tx.select().from(aiCostReservations).where(eq(aiCostReservations.requestId, requestId)).for("update");
    if (!row || row.periodKey !== hint.periodKey || row.area !== hint.area) return reject("RESERVATION_CHANGED");
    if (row.status === "RELEASED") return { requestId, status: "RELEASED" as const, duplicate: true };
    if (row.status !== "RESERVED" || row.transportState !== "NOT_SENT") return reject("TRANSPORT_UNCERTAIN");
    // Until the additive migration is installed, legacy reservations have no request row.
    let dispatch: { state: typeof aiDispatchRequests.$inferSelect.state } | undefined;
    try {
      [dispatch] = await tx.select({ state: aiDispatchRequests.state }).from(aiDispatchRequests).where(eq(aiDispatchRequests.requestId, requestId)).for("update");
    } catch (error) {
      if (!tableMissing(error)) throw error;
    }
    if (dispatch && dispatch.state !== "RESERVED") return reject("TRANSPORT_UNCERTAIN");
    for (const budget of [global, area]) {
      const remaining = numeric(budget.reservedNanoUsd) - numeric(row.maxNanoUsd);
      if (remaining < BigInt(0) || !Number.isSafeInteger(budget.revision + 1)) return reject("CORRUPT_TOTAL");
      await tx.update(aiBudgetPeriods).set({ reservedNanoUsd: remaining.toString(), revision: budget.revision + 1, updatedAt: new Date() })
        .where(and(eq(aiBudgetPeriods.periodKey, row.periodKey), eq(aiBudgetPeriods.area, budget.area)));
    }
    await tx.update(aiCostReservations).set({ status: "RELEASED", updatedAt: new Date() }).where(eq(aiCostReservations.requestId, requestId));
    if (dispatch) await tx.update(aiDispatchRequests).set({ state: "RELEASED", updatedAt: new Date() }).where(eq(aiDispatchRequests.requestId, requestId));
    return { requestId, status: "RELEASED" as const, duplicate: false };
  });
  for (let attempt=0;;attempt++) {
    try { return await release(); }
    catch(error) { if(attempt>=2 || !transientDbLock(error)) throw error; }
  }
}
