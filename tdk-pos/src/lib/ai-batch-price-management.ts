import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiBatchCurrentPrices, aiBatchPrices, aiModels, auditLogs } from "@/db/schema";
import { officialOpenAiSource, parseModelUsd } from "@/lib/ai-model-policy";
import { ModelConflict, ModelInputError, ModelNotFound } from "@/lib/ai-model-management";

const idOk = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_.:-]{1,160}$/.test(x);
const revisionOk = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const bad = (): never => { throw new ModelInputError("Batch 가격 입력을 확인해 주세요."); };
const dateOnly = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x && x <= new Date().toISOString().slice(0, 10);

/** Called only by the existing owner-authenticated, same-origin administration route. */
export async function createBatchPriceDraft(input: Record<string, unknown>, actorId: number) {
  if (input.tariffType !== "BATCH" || !idOk(input.modelId) || !revisionOk(input.modelRevision) || !revisionOk(actorId) || actorId === 0 ||
      input.currency !== "USD" || input.unitTokens !== 1000000 || input.cacheStatus !== "PRICED" ||
      typeof input.inputUsd !== "string" || parseModelUsd(input.inputUsd) === null || typeof input.cachedInputUsd !== "string" || parseModelUsd(input.cachedInputUsd) === null ||
      typeof input.outputUsd !== "string" || parseModelUsd(input.outputUsd) === null || typeof input.conditions !== "string" || input.conditions.trim().length < 10 || input.conditions.length > 500 ||
      typeof input.sourceUrl !== "string" || input.sourceUrl.length > 500 || !officialOpenAiSource(input.sourceUrl) || typeof input.supportSourceUrl !== "string" || input.supportSourceUrl.length > 500 || !officialOpenAiSource(input.supportSourceUrl) ||
      !dateOnly(input.verifiedAt) || typeof input.effectiveFrom !== "string" || !Number.isFinite(Date.parse(input.effectiveFrom)) || Date.parse(input.effectiveFrom) > Date.now()) return bad();
  const { modelId, modelRevision, inputUsd, cachedInputUsd, outputUsd, conditions, sourceUrl, supportSourceUrl, verifiedAt, effectiveFrom } = input;
  return db.transaction(async tx => {
    const [model] = await tx.select().from(aiModels).where(eq(aiModels.modelId, modelId)).for("update");
    if (!model) throw new ModelNotFound("모델을 찾을 수 없습니다.");
    if (model.revision !== modelRevision) throw new ModelConflict("모델 정보가 변경되었습니다.");
    const [created] = await tx.insert(aiBatchPrices).values({ modelId, inputUsd, cachedInputUsd, outputUsd, conditions, sourceUrl, supportSourceUrl, verifiedAt: new Date(`${verifiedAt}T00:00:00Z`), effectiveFrom: new Date(effectiveFrom) }).$returningId();
    await tx.insert(auditLogs).values({ staffId: actorId, actionType: "AI_BATCH_PRICE_DRAFT", entityType: "AI_MODEL", entityId: created.priceVersion, description: JSON.stringify({ modelId, tariffType: "BATCH" }) });
    return { priceVersion: created.priceVersion };
  });
}

/** The caller must perform the same OWNER reauthentication as Standard approval. */
export async function approveBatchPrice(input: Record<string, unknown>, actorId: number) {
  if (input.tariffType !== "BATCH" || !idOk(input.modelId) || !revisionOk(input.modelRevision) || !revisionOk(input.priceVersion) || input.priceVersion === 0 ||
      !(input.currentRevision === null || revisionOk(input.currentRevision)) || input.manualConfirmed !== true || input.supportConfirmed !== true || input.boundedRatesVerified !== true || !revisionOk(actorId) || actorId === 0) return bad();
  const { modelId, modelRevision, priceVersion, currentRevision } = input;
  return db.transaction(async tx => {
    const [model] = await tx.select().from(aiModels).where(eq(aiModels.modelId, modelId)).for("update");
    if (!model) throw new ModelNotFound("모델을 찾을 수 없습니다.");
    if (model.revision !== modelRevision) throw new ModelConflict("모델 정보가 변경되었습니다.");
    const [current] = await tx.select().from(aiBatchCurrentPrices).where(eq(aiBatchCurrentPrices.modelId, modelId)).for("update");
    if ((current?.revision ?? null) !== currentRevision) throw new ModelConflict("Batch 현재 가격이 변경되었습니다.");
    const [price] = await tx.select().from(aiBatchPrices).where(and(eq(aiBatchPrices.modelId, modelId), eq(aiBatchPrices.priceVersion, priceVersion))).for("update");
    if (!price) throw new ModelNotFound("Batch 가격을 찾을 수 없습니다.");
    if (price.approvalStatus !== "DRAFT" || price.approvedAt || price.approvedByStaffId) throw new ModelConflict("이미 처리된 가격입니다.");
    if (current) {
      const [previous] = await tx.select().from(aiBatchPrices).where(and(eq(aiBatchPrices.modelId, modelId), eq(aiBatchPrices.priceVersion, current.priceVersion))).for("update");
      if (!previous || previous.approvalStatus !== "APPROVED" || price.effectiveFrom.getTime() <= previous.effectiveFrom.getTime()) throw new ModelConflict("이전 가격보다 늦은 적용 시각이 필요합니다.");
    }
    if (!Number.isFinite(price.effectiveFrom.getTime()) || price.effectiveFrom.getTime() > Date.now() || !officialOpenAiSource(price.sourceUrl) || !officialOpenAiSource(price.supportSourceUrl) ||
        parseModelUsd(price.inputUsd) === null || parseModelUsd(price.cachedInputUsd) === null || parseModelUsd(price.outputUsd) === null || price.conditions.trim().length < 10) return bad();
    const now = new Date();
    await tx.update(aiBatchPrices).set({ approvalStatus: "APPROVED", approvedByStaffId: actorId, approvedAt: now }).where(eq(aiBatchPrices.priceVersion, priceVersion));
    if (current) {
      if (!Number.isSafeInteger(current.revision + 1)) throw new ModelConflict("가격 revision 범위를 초과했습니다.");
      await tx.update(aiBatchCurrentPrices).set({ priceVersion, revision: current.revision + 1, updatedAt: now }).where(eq(aiBatchCurrentPrices.modelId, modelId));
    } else await tx.insert(aiBatchCurrentPrices).values({ modelId, priceVersion });
    await tx.insert(auditLogs).values({ staffId: actorId, actionType: "AI_BATCH_PRICE_APPROVE", entityType: "AI_MODEL", entityId: priceVersion, description: JSON.stringify({ modelId, tariffType: "BATCH", previousPriceVersion: current?.priceVersion ?? null, supportConfirmed: true, boundedRatesVerified: true }) });
    return { priceVersion, revision: current ? current.revision + 1 : 0, executable: false };
  });
}

export async function getBatchPriceStatus(modelId: string) {
  if (!idOk(modelId)) return bad();
  const [model] = await db.select().from(aiModels).where(eq(aiModels.modelId, modelId));
  if (!model) throw new ModelNotFound("모델을 찾을 수 없습니다.");
  const prices = await db.select().from(aiBatchPrices).where(eq(aiBatchPrices.modelId, modelId));
  const [current] = await db.select().from(aiBatchCurrentPrices).where(eq(aiBatchCurrentPrices.modelId, modelId));
  const price = prices.find(row => row.priceVersion === current?.priceVersion);
  if (current && (!price || price.approvalStatus !== "APPROVED")) throw new ModelConflict("Batch 가격 참조가 일치하지 않습니다.");
  return { tariffType: "BATCH" as const, status: price ? "APPROVED" as const : prices.length ? "UNAPPROVED" as const : "NO_PRICE" as const, currentRevision: current?.revision ?? null, currentPrice: price ?? null, history: prices, executable: false as const, availabilityReason: "BATCH_EXECUTION_NOT_IMPLEMENTED" as const, commonSafetyChecked: false as const };
}
