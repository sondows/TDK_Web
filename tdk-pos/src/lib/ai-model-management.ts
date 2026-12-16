import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiModels, aiModelPrices, aiModelPriceReviews, aiModelDiscoverySnapshots, aiModelDiscoveries, auditLogs, systemSettings } from "@/db/schema";
import { canUseManagedModel, compareModelPrices, officialOpenAiSource, parseModelUsd, validModelPrice, type ModelPrice } from "@/lib/ai-model-policy";
import { getOpenAiModelsForUpdate } from "@/lib/openai-api-settings";
import { getManagedPriceCapsInTransaction, managedPriceCapsConfigured, type ManagedPriceCaps } from "@/lib/ai-model-safety-policy";
import type { AiCallPurpose } from "@/lib/ai-call-purpose";
import { parseCacheWriteUsd } from "@/lib/ai-admin-cache-cost";

export class ModelInputError extends Error {}
export class ModelConflict extends Error {}
export class ModelNotFound extends Error {}
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type ModelRow = typeof aiModels.$inferSelect;
type PriceRow = typeof aiModelPrices.$inferSelect;
const idOk = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_.:-]{1,160}$/.test(id);
const textOk = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const dateOk = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const instant = (v: unknown): Date | null => {
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(v) || !Number.isFinite(Date.parse(v))) return null;
  const d = new Date(v);
  return d.toISOString().slice(0,19) === v.slice(0,19) ? d : null;
};
const revOk = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
function fail(): never { throw new ModelInputError("입력값과 모델 승인 조건을 확인해 주세요."); }
async function audit(tx: Transaction, actorId: number, action: string, modelId: string, details: object = {}) {
  await tx.insert(auditLogs).values({ staffId: actorId, actionType: action, entityType: "AI_MODEL", description: JSON.stringify({ modelId, ...details }) });
}
async function lockModel(tx: Transaction, id: string, revision: number) {
  const [row] = await tx.select().from(aiModels).where(eq(aiModels.modelId, id)).for("update");
  if (!row) throw new ModelNotFound("등록된 모델이 없습니다.");
  if (row.revision !== revision) throw new ModelConflict("다른 관리자가 모델을 변경했습니다. 다시 확인해 주세요.");
  return row;
}
async function accessibleForUpdate(tx: Transaction, id: string, expectedGeneration?: number, requireEnabled = false) {
  // Lock the credential generation before inspecting either catalog representation.
  const legacy = await getOpenAiModelsForUpdate(tx);
  const [meta] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, "api_openai_v1_meta")).for("update");
  let generation: number;
  try {
    const v = JSON.parse(meta?.settingValue ?? "null");
    if (!v || !Number.isSafeInteger(v.keyGeneration) || !v.parts || expectedGeneration !== undefined && v.keyGeneration !== expectedGeneration || requireEnabled && v.enabled !== true) return false;
    generation = v.keyGeneration;
  }
  catch { return false; }
  if (legacy.includes(id)) return true;
  const [snapshot] = await tx.select().from(aiModelDiscoverySnapshots).where(eq(aiModelDiscoverySnapshots.keyGeneration, generation)).for("update");
  // Discovery snapshot DATETIME is stored as UTC wall time, matching connection ISO time.
  if (!snapshot || snapshot.status !== "OK") return false;
  const [connection] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, "api_openai_v1_connection")).for("update");
  try {
    const result = JSON.parse(connection?.settingValue ?? "null");
    if (!result || result.generation !== generation || result.status !== "OK" || typeof result.checkedAt !== "string" ||
      !Number.isFinite(Date.parse(result.checkedAt)) || result.checkedAt.slice(0,19) !== snapshot.checkedAt.toISOString().slice(0,19)) return false;
  } catch { return false; }
  const [found] = await tx.select().from(aiModelDiscoveries).where(and(eq(aiModelDiscoveries.keyGeneration, generation), eq(aiModelDiscoveries.modelId, id))).for("update");
  return Boolean(found);
}
function priceAsPolicy(p: PriceRow): ModelPrice | null {
  if (p.inputUsd === null || p.outputUsd === null || !p.verifiedAt) return null;
  return { inputUsd: p.inputUsd, cachedInputUsd: p.cachedInputUsd, outputUsd: p.outputUsd, cacheStatus: p.cacheStatus,
    serviceTier: p.serviceTier, conditions: p.conditionsText, sourceUrl: p.sourceUrl, verifiedAt: p.verifiedAt.toISOString().slice(0,10) };
}
async function currentPrice(tx: Transaction, row: ModelRow, forUpdate = true) {
  if (row.currentPriceVersion === null) return null;
  const query = tx.select().from(aiModelPrices).where(and(eq(aiModelPrices.modelId, row.modelId), eq(aiModelPrices.priceVersion, row.currentPriceVersion)));
  const [p] = forUpdate ? await query.for("update") : await query;
  return p ?? null;
}
async function reviewsForModel(tx: Transaction, modelId: string) {
  return tx.select().from(aiModelPriceReviews).where(eq(aiModelPriceReviews.modelId, modelId)).for("update");
}
async function manualPriceConfirmation(tx:Transaction, row:ModelRow, reviews:(typeof aiModelPriceReviews.$inferSelect)[]) {
  if (row.priceReviewRequired || row.currentPriceVersion === null || reviews.some(review => review.status === "PENDING")) return null;
  const entries = await tx.select().from(auditLogs).where(and(eq(auditLogs.entityType,"AI_MODEL"),eq(auditLogs.actionType,"AI_MODEL_MANUAL_PRICE_APPROVE"),eq(auditLogs.entityId,row.currentPriceVersion)));
  for (const entry of entries.sort((a,b)=>b.auditLogId-a.auditLogId)) {
    try { const data=JSON.parse(entry.description ?? "null"); if(data?.modelId===row.modelId && data?.profile==="STANDARD_SHORT_NO_SURCHARGES" && entry.staffId) return {staffId:entry.staffId,confirmedAt:entry.createdAt,verifiedAt:data.verifiedAt as string,sourceUrl:data.sourceUrl as string,conditions:data.conditions as string}; }
    catch { /* Ignore malformed historical audit records. */ }
  }
  return null;
}

async function requireApprovable(tx: Transaction, row: ModelRow) {
  const p = await currentPrice(tx, row), price = p && priceAsPolicy(p);
  const manualVerified = await manualPriceConfirmation(tx,row,await reviewsForModel(tx,row.modelId));
  if (!await accessibleForUpdate(tx, row.modelId) || !row.textVerified || !row.textVerifiedAt || !row.textSource || !officialOpenAiSource(row.textSource) ||
      (row.shutdownAt && row.shutdownAt.getTime() <= Date.now()) || row.priceReviewRequired || !p || p.approvalStatus !== "APPROVED" ||
      p.effectiveFrom.getTime() > Date.now() || p.effectiveUntil || !manualVerified || !price || !validModelPrice(price) || price.cacheStatus === "UNKNOWN") fail();
}

function safetyPolicyPublic(caps: ManagedPriceCaps) {
  return { maxInputUsd:caps.maxInputUsd, maxCachedInputUsd:caps.maxCachedInputUsd, maxOutputUsd:caps.maxOutputUsd,
    revision:caps.revision, updatedAt:caps.updatedAt?.toISOString() ?? null, updatedByStaffId:caps.updatedByStaffId, updatedByName:caps.updatedByName };
}

function policyReasons(row: ModelRow, price: PriceRow | undefined, accessible: boolean, caps: ManagedPriceCaps, manualVerified:boolean,
  purpose: AiCallPurpose, now: number) {
  const reasons: string[] = [];
  if (!row.enabled || (purpose === "ORDER" && !row.orderEnabled) || (purpose === "TRANSLATION" && !row.translationEnabled)) reasons.push("ADMIN_APPROVAL_REQUIRED");
  if (!accessible) reasons.push("API_ACCESS_UNCONFIRMED");
  if (!row.textVerified || !row.textSource || !officialOpenAiSource(row.textSource) || !row.textVerifiedAt) reasons.push("TEXT_SUPPORT_UNCONFIRMED");
  const current = price && price.approvalStatus === "APPROVED" && !price.effectiveUntil && price.effectiveFrom.getTime() <= now ? price : null;
  const policyPrice = current && priceAsPolicy(current);
  if (row.priceReviewRequired || !policyPrice || !validModelPrice(policyPrice) || policyPrice.cacheStatus === "UNKNOWN") reasons.push("PRICE_UNCONFIRMED");
  if (!manualVerified) reasons.push("PRICE_CONDITIONS_UNCONFIRMED");
  if (!managedPriceCapsConfigured(caps)) reasons.push("SAFETY_CAPS_UNSET");
  if (row.shutdownAt && row.shutdownAt.getTime() <= now) reasons.push("MODEL_SHUTDOWN");
  if (policyPrice && managedPriceCapsConfigured(caps)) {
    const input = parseModelUsd(policyPrice.inputUsd), cached = policyPrice.cachedInputUsd === null ? null : parseModelUsd(policyPrice.cachedInputUsd);
    const output = parseModelUsd(policyPrice.outputUsd), maxInput = parseModelUsd(caps.maxInputUsd),
      maxCached = parseModelUsd(caps.maxCachedInputUsd), maxOutput = parseModelUsd(caps.maxOutputUsd);
    if (input === null || output === null || maxInput === null || maxCached === null || maxOutput === null || input > maxInput ||
        policyPrice.cacheStatus === "PRICED" && (cached === null || cached > maxCached) || output > maxOutput) reasons.push("PRICE_CAP_EXCEEDED");
  }
  return reasons;
}

export async function listManagedModels(id?: string) {
  if (id !== undefined && !idOk(id)) fail();
  return db.transaction(async tx => {
    const rows = id === undefined ? await tx.select().from(aiModels) : await tx.select().from(aiModels).where(eq(aiModels.modelId, id));
    if (id && !rows.length) throw new ModelNotFound("등록된 모델이 없습니다.");
    const prices = await tx.select().from(aiModelPrices);
    const allReviews = await tx.select().from(aiModelPriceReviews);
    const safetyPolicy = await getManagedPriceCapsInTransaction(tx);
    const models = [];
    for (const row of rows) {
      const available = await accessibleForUpdate(tx,row.modelId);
      const history = prices.filter(p => p.modelId === row.modelId);
      const reviews = allReviews.filter(review => review.modelId === row.modelId);
      const manualConfirmation = await manualPriceConfirmation(tx,row,reviews);
      const verifiedReview = Boolean(manualConfirmation);
      const p = history.find(item => item.priceVersion === row.currentPriceVersion);
      const validCurrent = p && p.approvalStatus === "APPROVED" && !p.effectiveUntil && p.effectiveFrom.getTime() <= Date.now();
      const policyInput = { accessible:available, enabled:Boolean(row.enabled), textVerified:Boolean(row.textVerified), textSource:row.textSource ?? "",
        price:validCurrent ? priceAsPolicy(p) : null, priceReviewRequired:Boolean(row.priceReviewRequired) || !verifiedReview, shutdownAt:row.shutdownAt?.toISOString() ?? null,
        boundedRatesVerified:verifiedReview, maxInputUsd:safetyPolicy.maxInputUsd,
        maxCachedInputUsd:safetyPolicy.maxCachedInputUsd, maxOutputUsd:safetyPolicy.maxOutputUsd, now:Date.now() };
      const publicReviews=reviews.map(review=>({reviewId:review.reviewId,revision:review.revision,status:review.status,reasonCode:review.reasonCode,
        checkedAt:review.checkedAt,confirmedAt:review.confirmedAt,confirmedByStaffId:review.confirmedByStaffId}));
      models.push({ ...row, prices:history, priceReviews:publicReviews, manualConfirmation, priceReviewVerified:verifiedReview, accessStatus:available ? "AVAILABLE" : "UNCONFIRMED_OR_UNAVAILABLE",
        orderPolicyEligible:canUseManagedModel({ ...policyInput, purposeEnabled:Boolean(row.orderEnabled) }),
        translationPolicyEligible:canUseManagedModel({ ...policyInput, purposeEnabled:Boolean(row.translationEnabled) }),
        orderPolicyReasons:policyReasons(row,p,available,safetyPolicy,verifiedReview,"ORDER",Date.now()),
        translationPolicyReasons:policyReasons(row,p,available,safetyPolicy,verifiedReview,"TRANSLATION",Date.now()),
        // Selection eligibility is exposed separately; the runtime remains disabled until budget enforcement is ready.
        callable:false });
    }
    return { models, safetyPolicy:safetyPolicyPublic(safetyPolicy), safetyPolicyConfigured:managedPriceCapsConfigured(safetyPolicy) };
  });
}

export type ManagedCallPolicy = {
  allowed: boolean;
  reasons: string[];
  modelId: string;
  purpose: AiCallPurpose;
  modelRevision: number | null;
  priceVersion: number | null;
  inputUsd: string | null;
  cachedInputUsd: string | null;
  cacheStatus: "PRICED" | "UNSUPPORTED" | "UNKNOWN" | null;
  outputUsd: string | null;
  serviceTier: string | null;
  priceConditions: string | null;
  policyCheckedAt: string;
  keyGeneration: number;
};

export async function getManagedCallPolicyInTransaction(tx: Transaction, input: {
  modelId: string; purpose: AiCallPurpose; keyGeneration: number;
}) : Promise<ManagedCallPolicy> {
  const [row] = await tx.select().from(aiModels).where(eq(aiModels.modelId, input.modelId)).for("update");
  const price = row ? await currentPrice(tx, row, true) : null;
  const reviewVerified = row ? Boolean(await manualPriceConfirmation(tx,row,await reviewsForModel(tx,row.modelId))) : false;
  const caps = await getManagedPriceCapsInTransaction(tx);
  const accessible = row ? await accessibleForUpdate(tx, row.modelId, input.keyGeneration, true) : false;
  const now = Date.now();
  const validCurrent = price && price.approvalStatus === "APPROVED" && !price.effectiveUntil && price.effectiveFrom.getTime() <= now;
  const policyPrice = validCurrent ? priceAsPolicy(price) : null;
  const reasons = row ? policyReasons(row, price ?? undefined, accessible, caps, reviewVerified, input.purpose, now) : ["MODEL_NOT_REGISTERED"];
  if (row && !reviewVerified && !reasons.includes("PRICE_CONDITIONS_UNCONFIRMED")) reasons.push("PRICE_CONDITIONS_UNCONFIRMED");
  const eligible = Boolean(row && reviewVerified && canUseManagedModel({ accessible, enabled:Boolean(row.enabled),
    purposeEnabled:Boolean(input.purpose === "ORDER" ? row.orderEnabled : input.purpose === "TRANSLATION" ? row.translationEnabled : true), textVerified:Boolean(row.textVerified),
    textSource:row.textSource ?? "", price:policyPrice, priceReviewRequired:Boolean(row.priceReviewRequired),
    shutdownAt:row.shutdownAt?.toISOString() ?? null, boundedRatesVerified:reviewVerified,
    maxInputUsd:caps.maxInputUsd, maxCachedInputUsd:caps.maxCachedInputUsd, maxOutputUsd:caps.maxOutputUsd, now }));
  return { allowed:eligible, reasons:eligible ? [] : reasons, modelId:input.modelId, purpose:input.purpose, modelRevision:row?.revision ?? null,
    priceVersion:validCurrent ? price.priceVersion : null, inputUsd:validCurrent ? price.inputUsd : null,
    cachedInputUsd:validCurrent ? price.cachedInputUsd : null, cacheStatus:validCurrent ? price.cacheStatus : null,
    outputUsd:validCurrent ? price.outputUsd : null, serviceTier:validCurrent ? price.serviceTier : null,
    priceConditions:validCurrent ? price.conditionsText : null, policyCheckedAt:new Date(now).toISOString(), keyGeneration:input.keyGeneration };
}

export async function isManagedModelSelectableInTransaction(tx: Transaction, modelId: string, purpose: AiCallPurpose) {
  if (!idOk(modelId)) return false;
  const [meta] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, "api_openai_v1_meta")).for("update");
  let keyGeneration: number;
  try {
    const value = JSON.parse(meta?.settingValue ?? "null");
    if (!value || !Number.isSafeInteger(value.keyGeneration)) return false;
    keyGeneration = value.keyGeneration;
  } catch { return false; }
  return (await getManagedCallPolicyInTransaction(tx, { modelId, purpose, keyGeneration })).allowed;
}

export async function listCurrentDiscoveredModelIds() {
  return db.transaction(async tx => {
    const [metaRow] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, "api_openai_v1_meta"));
    let generation: number;
    try {
      const meta = JSON.parse(metaRow?.settingValue ?? "null");
      if (!meta || !Number.isSafeInteger(meta.keyGeneration) || !meta.parts) return [] as string[];
      generation = meta.keyGeneration;
    } catch { return [] as string[]; }
    const [snapshot] = await tx.select().from(aiModelDiscoverySnapshots).where(eq(aiModelDiscoverySnapshots.keyGeneration, generation));
    const [connection] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, "api_openai_v1_connection"));
    try {
      const result = JSON.parse(connection?.settingValue ?? "null");
      if (!snapshot || snapshot.status !== "OK" || !result || result.generation !== generation || result.status !== "OK" ||
          typeof result.checkedAt !== "string" || result.checkedAt.slice(0,19) !== snapshot.checkedAt.toISOString().slice(0,19)) return [] as string[];
    } catch { return [] as string[]; }
    const rows = await tx.select({ modelId: aiModelDiscoveries.modelId }).from(aiModelDiscoveries)
      .where(eq(aiModelDiscoveries.keyGeneration, generation));
    return rows.map(row => row.modelId).sort((a,b) => a.localeCompare(b));
  });
}

export async function registerManagedModel(input: Record<string, unknown>, actorId: number) {
  if (!idOk(input.modelId) || !textOk(input.displayName,160) || !input.displayName.trim() || !textOk(input.notes ?? "",5000)) fail();
  const id = input.modelId, displayName = input.displayName, notes = String(input.notes ?? "");
  await db.transaction(async tx => {
    const [existing] = await tx.select().from(aiModels).where(eq(aiModels.modelId,id)).for("update");
    if (existing) throw new ModelConflict("이미 등록된 모델입니다.");
    await tx.insert(aiModels).values({ modelId:id, displayName, notes:notes || null, createdByStaffId:actorId, updatedByStaffId:actorId });
    await audit(tx, actorId, "AI_MODEL_REGISTER", id);
  }).catch(error => { if (error && typeof error === "object" && "code" in error && error.code === "ER_DUP_ENTRY") throw new ModelConflict("이미 등록된 모델입니다."); throw error; });
}

export async function updateManagedModel(input: Record<string, unknown>, actorId: number) {
  if (!idOk(input.modelId) || !revOk(input.revision) || !textOk(input.displayName,160) || !input.displayName.trim() ||
    !textOk(input.notes ?? "",5000) || typeof input.textVerified !== "boolean" || typeof input.enabled !== "boolean" ||
    typeof input.orderEnabled !== "boolean" || typeof input.translationEnabled !== "boolean" || !textOk(input.textSource ?? "",500) ||
    !(input.textVerifiedAt === null || dateOk(input.textVerifiedAt)) || !(input.shutdownAt === null || instant(input.shutdownAt))) fail();
  if (input.textVerified && (!input.textSource || !officialOpenAiSource(String(input.textSource)) || !input.textVerifiedAt || String(input.textVerifiedAt) > new Date().toISOString().slice(0,10))) fail();
  const id = input.modelId, revision = input.revision;
  await db.transaction(async tx => {
    const row = await lockModel(tx,id,revision);
    const next = { ...row, displayName: String(input.displayName), notes: String(input.notes ?? "") || null,
      textVerified: input.textVerified ? 1 : 0, textSource: String(input.textSource ?? "") || null,
      textVerifiedAt: input.textVerifiedAt ? new Date(`${input.textVerifiedAt}T00:00:00Z`) : null,
      shutdownAt: input.shutdownAt ? instant(input.shutdownAt) : null, enabled: input.enabled ? 1 : 0,
      orderEnabled: input.orderEnabled ? 1 : 0, translationEnabled: input.translationEnabled ? 1 : 0 };
    if ((!row.enabled && next.enabled) || (!row.orderEnabled && next.orderEnabled) || (!row.translationEnabled && next.translationEnabled)) await requireApprovable(tx,next);
    await tx.update(aiModels).set({ ...next, revision: revision+1, updatedByStaffId: actorId, updatedAt: new Date() }).where(eq(aiModels.modelId,id));
    await audit(tx,actorId,"AI_MODEL_UPDATE",id);
  });
}

export async function approveManualManagedPrice(input:Record<string,unknown>, actorId:number) {
  const hasWritePrice = input.cacheWrite30mUsd !== undefined || input.cacheWriteCondition !== undefined;
  if (hasWritePrice && (parseCacheWriteUsd(input.cacheWrite30mUsd) === null || input.cacheWriteCondition !== "STANDARD_30M")) fail();
  if (!idOk(input.modelId) || !revOk(input.revision) || !(input.currentPriceVersion === null || revOk(input.currentPriceVersion)) ||
      input.currency !== "USD" || input.unitTokens !== 1000000 || input.serviceTier !== "default" ||
      input.contextProfile !== "SHORT_272K" || input.surchargeProfile !== "NONE_FOR_REQUEST" || input.boundedRatesVerified !== true ||
      !textOk(input.conditions,500) || input.conditions.trim().length < 10 || !textOk(input.sourceUrl,500) ||
      !dateOk(input.verifiedAt) || input.verifiedAt > new Date().toISOString().slice(0,10) || !instant(input.effectiveFrom) ||
      !Array.isArray(input.pendingReviews) || input.pendingReviews.length > 200) fail();
  const price = {inputUsd:input.inputUsd,cachedInputUsd:input.cachedInputUsd,cacheStatus:input.cacheStatus,outputUsd:input.outputUsd,
    serviceTier:input.serviceTier,conditions:input.conditions,sourceUrl:input.sourceUrl,verifiedAt:input.verifiedAt} as ModelPrice;
  // The provider can encounter cached tokens; unsupported or unknown cache
  // rates do not supply a bounded cost for this request profile.
  if (!validModelPrice(price) || price.cacheStatus !== "PRICED") fail();
  const effectiveFrom=instant(input.effectiveFrom)!;
  if (effectiveFrom.getTime()>Date.now()) fail();
  const requested=input.pendingReviews as unknown[];
  if (requested.some(v=>!v || typeof v!=="object" || !revOk((v as Record<string,unknown>).reviewId) || !revOk((v as Record<string,unknown>).revision))) fail();
  const id=input.modelId, revision=input.revision;
  return db.transaction(async tx=>{
    const row=await lockModel(tx,id,revision);
    if (row.currentPriceVersion!==input.currentPriceVersion) throw new ModelConflict("현재 승인 가격이 변경되었습니다.");
    const old=await currentPrice(tx,row);
    const writePrice = hasWritePrice ? String(input.cacheWrite30mUsd) : old?.cacheWrite30mUsd ?? null;
    const writeCondition = hasWritePrice ? String(input.cacheWriteCondition) : old?.cacheWriteCondition ?? null;
    const reviews=await reviewsForModel(tx,id);
    const pending=reviews.filter(review=>review.status==="PENDING");
    if (pending.length!==requested.length || pending.some(review=>!requested.some(v=>{
      const item=v as Record<string,unknown>;return item.reviewId===review.reviewId && item.revision===review.revision;
    }))) throw new ModelConflict("가격 검토 상태가 변경되었습니다.");
    if (pending.some(review=>review.basePriceVersion!==row.currentPriceVersion || review.reasonDetail!=="공식 문서의 통화, 단위 또는 적용 조건을 안전하게 확정하지 못했습니다.")) {
      throw new ModelConflict("별도로 해결해야 하는 가격 검토가 남아 있습니다.");
    }
    const allPrices=await tx.select().from(aiModelPrices).where(eq(aiModelPrices.modelId,id)).for("update");
    const active=allPrices.filter(p=>p.approvalStatus==="APPROVED" && !p.effectiveUntil);
    if (old && (old.approvalStatus!=="APPROVED" || old.effectiveUntil) || active.length>1 ||
        old && active.some(p=>p.priceVersion!==old.priceVersion) || !old && active.length) throw new ModelConflict("승인 가격 이력이 일치하지 않습니다.");
    const previous=old && priceAsPolicy(old);
    const previousManual=await manualPriceConfirmation(tx,{...row,priceReviewRequired:0},reviews.filter(review=>review.status!=="PENDING"));
    const sameRates=previous && parseModelUsd(previous.inputUsd)===parseModelUsd(price.inputUsd) && parseModelUsd(previous.outputUsd)===parseModelUsd(price.outputUsd) &&
      previous.cacheStatus===price.cacheStatus && parseModelUsd(previous.cachedInputUsd)===parseModelUsd(price.cachedInputUsd) && previous.serviceTier===price.serviceTier;
    const sameWrite = old && (writePrice === null ? old.cacheWrite30mUsd === null : parseCacheWriteUsd(writePrice) === parseCacheWriteUsd(old.cacheWrite30mUsd)) && writeCondition === old.cacheWriteCondition;
    const same=Boolean(previous && sameWrite && (compareModelPrices(previous,price)==="SAME" || previousManual && sameRates));
    const effectiveWritePrice = same || hasWritePrice ? writePrice : null;
    const effectiveWriteCondition = same || hasWritePrice ? writeCondition : null;
    let version=old?.priceVersion ?? 0;
    if (!same) {
      if (old && effectiveFrom.getTime()<=old.effectiveFrom.getTime()) fail();
      if (old) await tx.update(aiModelPrices).set({approvalStatus:"RETIRED",effectiveUntil:effectiveFrom}).where(eq(aiModelPrices.priceVersion,old.priceVersion));
      const [created]=await tx.insert(aiModelPrices).values({modelId:id,inputUsd:price.inputUsd,cachedInputUsd:price.cachedInputUsd,cacheStatus:"PRICED",
        outputUsd:price.outputUsd,serviceTier:"default",conditionsText:price.conditions,sourceUrl:price.sourceUrl,verifiedAt:new Date(`${price.verifiedAt}T00:00:00Z`),
        cacheWrite30mUsd:effectiveWritePrice,cacheWriteCondition:effectiveWriteCondition,effectiveFrom,approvalStatus:"APPROVED",boundedRatesVerified:1,approvedByStaffId:actorId,approvedAt:new Date()}).$returningId();
      version=created.priceVersion;
    }
    for (const review of pending) await tx.update(aiModelPriceReviews).set({status:"SUPERSEDED",approvedPriceVersion:version,
      revision:review.revision+1,updatedAt:new Date()}).where(eq(aiModelPriceReviews.reviewId,review.reviewId));
    await tx.update(aiModels).set({currentPriceVersion:version,priceReviewRequired:0,revision:revision+1,updatedByStaffId:actorId,updatedAt:new Date()}).where(eq(aiModels.modelId,id));
    const description=JSON.stringify({modelId:id,profile:"STANDARD_SHORT_NO_SURCHARGES",verifiedAt:price.verifiedAt,sourceUrl:price.sourceUrl,conditions:price.conditions,cacheWrite30mUsd:effectiveWritePrice,cacheWriteCondition:effectiveWriteCondition});
    if (description.length>1000) fail();
    await tx.insert(auditLogs).values({staffId:actorId,actionType:"AI_MODEL_MANUAL_PRICE_APPROVE",entityType:"AI_MODEL",entityId:version,description});
    return {priceVersion:version,changed:!same};
  });
}

// Exported for later provider integration; the active provider remains unchanged.
export { canUseManagedModel };
