import "server-only";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiModels, aiModelPrices, aiModelPriceReviews, aiModelDiscoverySnapshots, aiModelDiscoveries, auditLogs, systemSettings } from "@/db/schema";
import { canUseManagedModel, compareModelPrices, MODEL_READINESS_MESSAGES, officialOpenAiSource, parseModelUsd, validModelPrice, type ModelPrice } from "@/lib/ai-model-policy";
import type { AiCallPurpose } from "@/lib/ai-call-purpose";
import { parseCacheWriteUsd } from "@/lib/ai-admin-cache-cost";
import { priceApprovalStatus, type PriceApprovalStatus } from "@/lib/ai-price-approval";
import { OPENAI_STANDARD_PRICING_URL, type OpenAiStandardPrice } from "@/lib/openai-standard-pricing";
import { LUNA_MODEL } from "@/lib/ai-known-model";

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
const archiveKey = (id:string) => `ai_model_archive_v1_${createHash("sha256").update(id).digest("hex")}`;
const OFFICIAL_PRICE_CHANGED = "공식 Standard 단기 문맥 토큰 단가가 기존 승인 가격과 다릅니다.";
function fail(): never { throw new ModelInputError("입력값과 모델 승인 조건을 확인해 주세요."); }
async function audit(tx: Transaction, actorId: number, action: string, modelId: string, details: object = {}) {
  await tx.insert(auditLogs).values({ staffId: actorId, actionType: action, entityType: "AI_MODEL", description: JSON.stringify({ modelId, ...details }) });
}
async function isArchived(tx:Transaction, id:string) {
  const [marker] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey,archiveKey(id))).for("update");
  return Boolean(marker);
}
async function lockModel(tx: Transaction, id: string, revision: number, allowArchived = false) {
  const [row] = await tx.select().from(aiModels).where(eq(aiModels.modelId, id)).for("update");
  if (!row) throw new ModelNotFound("등록된 모델이 없습니다.");
  if (row.revision !== revision) throw new ModelConflict("모델 정보가 변경되었습니다. 최신 정보를 다시 불러와 주세요.");
  if (!allowArchived && await isArchived(tx,id)) throw new ModelConflict("등록 해제된 모델입니다. 먼저 복구해 주세요.");
  return row;
}
async function accessibleForUpdate(tx: Transaction, id: string, expectedGeneration?: number, requireEnabled = false) {
  // A preserved legacy catalog is display history, never current authorization.
  const [meta] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, "api_openai_v1_meta")).for("update");
  let generation: number;
  try {
    const v = JSON.parse(meta?.settingValue ?? "null");
    if (!v || !Number.isSafeInteger(v.keyGeneration) || !v.parts || expectedGeneration !== undefined && v.keyGeneration !== expectedGeneration || requireEnabled && v.enabled !== true) return false;
    generation = v.keyGeneration;
  }
  catch { return false; }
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

const lunaTextSupport = { textVerified: 1, textSource: LUNA_MODEL.source, textVerifiedAt: new Date(`${LUNA_MODEL.verifiedAt}T00:00:00Z`) };

function hasStoredTextSupport(row: ModelRow, now: number) {
  return Boolean(row.textVerified === 1 && row.textSource && officialOpenAiSource(row.textSource) &&
    row.textVerifiedAt && row.textVerifiedAt.getTime() <= now);
}

function confirmedLunaSupport(row: ModelRow, now: number) {
  return row.modelId === LUNA_MODEL.id && !hasStoredTextSupport(row, now) ? lunaTextSupport : null;
}

function modelReadinessReasons(row: ModelRow, accessible: boolean, now: number) {
  const reasons: (keyof typeof MODEL_READINESS_MESSAGES)[] = [];
  if (!accessible) reasons.push("API_ACCESS_UNCONFIRMED");
  if (!hasStoredTextSupport(row, now) && !confirmedLunaSupport(row, now)) reasons.push("TEXT_SUPPORT_UNCONFIRMED");
  if (row.shutdownAt && (!Number.isFinite(row.shutdownAt.getTime()) || row.shutdownAt.getTime() <= now)) reasons.push("MODEL_SHUTDOWN");
  return reasons;
}

async function requireActivatable(tx: Transaction, row: ModelRow) {
  const reasons = modelReadinessReasons(row, await accessibleForUpdate(tx, row.modelId, undefined, true), Date.now());
  if (reasons.length) throw new ModelInputError(reasons.map(reason => MODEL_READINESS_MESSAGES[reason]).join(" "));
}

function approvalStatus(row: ModelRow, price: PriceRow | null | undefined, reviews: (typeof aiModelPriceReviews.$inferSelect)[],
  confirmation: Awaited<ReturnType<typeof manualPriceConfirmation>>, now: number): PriceApprovalStatus {
  return priceApprovalStatus({ modelId:row.modelId, currentPriceVersion:row.currentPriceVersion, reviewRequired:Boolean(row.priceReviewRequired),
    pendingReview:reviews.some(review => review.status === "PENDING"),
    price:price ? { modelId:price.modelId, priceVersion:price.priceVersion, approvalStatus:price.approvalStatus,
      effectiveFrom:price.effectiveFrom, effectiveUntil:price.effectiveUntil, approvedByStaffId:price.approvedByStaffId,
      approvedAt:price.approvedAt, policy:priceAsPolicy(price) } : null,
    confirmation:confirmation && row.currentPriceVersion !== null ? { ...confirmation, modelId:row.modelId, priceVersion:row.currentPriceVersion } : null, now });
}

function policyReasons(row: ModelRow, accessible: boolean, purpose: AiCallPurpose, now: number, selecting = false) {
  const reasons: string[] = modelReadinessReasons(row, accessible, now);
  if (!row.enabled) reasons.push("MODEL_DISABLED");
  else if (!selecting && ((purpose === "ORDER" && !row.orderEnabled) || (purpose === "TRANSLATION" && !row.translationEnabled))) {
    reasons.push("ADMIN_APPROVAL_REQUIRED");
  }
  return reasons;
}

export async function listManagedModels(id?: string, includeArchived = false) {
  if (id !== undefined && !idOk(id)) fail();
  return db.transaction(async tx => {
    const rows = id === undefined ? await tx.select().from(aiModels) : await tx.select().from(aiModels).where(eq(aiModels.modelId, id));
    if (id && !rows.length) throw new ModelNotFound("등록된 모델이 없습니다.");
    const prices = await tx.select().from(aiModelPrices);
    const allReviews = await tx.select().from(aiModelPriceReviews);
    const models = [];
    for (const row of rows) {
      const archived = await isArchived(tx,row.modelId);
      if (archived && id === undefined && !includeArchived) continue;
      const available = await accessibleForUpdate(tx,row.modelId,undefined,true);
      const history = prices.filter(p => p.modelId === row.modelId);
      const reviews = allReviews.filter(review => review.modelId === row.modelId);
      const manualConfirmation = await manualPriceConfirmation(tx,row,reviews);
      const p = history.find(item => item.priceVersion === row.currentPriceVersion);
      const now = Date.now();
      const approval = approvalStatus(row,p,reviews,manualConfirmation,now);
      const verifiedReview = approval === "APPROVED";
      const supportToSave = confirmedLunaSupport(row, now);
      const orderReasons = policyReasons(row, available, "ORDER", now);
      const orderSelectionReasons = policyReasons(row, available, "ORDER", now, true);
      const translationReasons = policyReasons(row, available, "TRANSLATION", now);
      const translationSelectionReasons = policyReasons(row, available, "TRANSLATION", now, true);
      const publicReviews=reviews.map(review=>({reviewId:review.reviewId,revision:review.revision,status:review.status,reasonCode:review.reasonCode,
        checkedAt:review.checkedAt,confirmedAt:review.confirmedAt,confirmedByStaffId:review.confirmedByStaffId}));
      models.push({ ...row, ...supportToSave, textSupportNeedsSave:Boolean(supportToSave), textSupportConfirmed:Boolean(supportToSave || hasStoredTextSupport(row, now)),
        archived, prices:history, priceReviews:publicReviews, manualConfirmation, priceApprovalStatus:approval, priceReviewVerified:verifiedReview, accessStatus:available ? "AVAILABLE" : "UNCONFIRMED_OR_UNAVAILABLE",
        orderPolicyEligible:!archived && orderReasons.length === 0,
        orderSelectionEligible:!archived && orderSelectionReasons.length === 0,
        translationPolicyEligible:!archived && translationReasons.length === 0,
        translationSelectionEligible:!archived && translationSelectionReasons.length === 0,
        orderPolicyReasons:orderReasons, orderSelectionReasons,
        translationPolicyReasons:translationReasons, translationSelectionReasons,
        // Selection eligibility is exposed separately; the runtime remains disabled until budget enforcement is ready.
        callable:false });
    }
    return { models };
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
  const archived = row ? await isArchived(tx,row.modelId) : false;
  const price = row ? await currentPrice(tx, row, true) : null;
  const accessible = row ? await accessibleForUpdate(tx, row.modelId, input.keyGeneration, true) : false;
  const now = Date.now();
  const validCurrent = price && !price.effectiveUntil && price.effectiveFrom.getTime() <= now;
  const reasons = row && !archived ? policyReasons(row,accessible,input.purpose,now) : ["MODEL_NOT_REGISTERED"];
  return { allowed:reasons.length === 0, reasons, modelId:input.modelId, purpose:input.purpose, modelRevision:row?.revision ?? null,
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
  return db.transaction(async tx => {
    const [existing] = await tx.select().from(aiModels).where(eq(aiModels.modelId,id)).for("update");
    if (existing) {
      if (!await isArchived(tx,id)) throw new ModelConflict("이미 등록된 모델입니다.");
      await tx.delete(systemSettings).where(eq(systemSettings.settingKey,archiveKey(id)));
      await tx.update(aiModels).set({enabled:0,revision:existing.revision+1,updatedByStaffId:actorId,updatedAt:new Date()}).where(eq(aiModels.modelId,id));
      await audit(tx,actorId,"AI_MODEL_RESTORE",id);
      return { restored:true };
    }
    await tx.insert(aiModels).values({ modelId:id, displayName, notes:notes || null,
      ...(id === LUNA_MODEL.id ? lunaTextSupport : {}),
      createdByStaffId:actorId, updatedByStaffId:actorId });
    await audit(tx, actorId, "AI_MODEL_REGISTER", id);
    return { restored:false };
  }).catch(error => { if (error && typeof error === "object" && "code" in error && error.code === "ER_DUP_ENTRY") throw new ModelConflict("이미 등록된 모델입니다."); throw error; });
}

export async function archiveManagedModel(input:Record<string,unknown>, actorId:number) {
  if (!idOk(input.modelId) || !revOk(input.revision)) fail();
  const id=input.modelId, revision=input.revision;
  await db.transaction(async tx => {
    const row=await lockModel(tx,id,revision);
    await tx.insert(systemSettings).values({settingKey:archiveKey(id),settingValue:id,updatedByStaffId:actorId});
    await tx.update(aiModels).set({enabled:0,revision:revision+1,updatedByStaffId:actorId,updatedAt:new Date()}).where(eq(aiModels.modelId,id));
    await audit(tx,actorId,"AI_MODEL_ARCHIVE",id,{previousEnabled:Boolean(row.enabled),priceVersion:row.currentPriceVersion});
  });
}

/** Records a review without changing a previously approved price or its version. */
export async function flagOfficialPriceChanges(prices:OpenAiStandardPrice[], actorId:number) {
  return db.transaction(tx=>flagOfficialPriceChangesInTransaction(tx,prices,actorId));
}
export async function flagOfficialPriceChangesInTransaction(tx:Transaction,prices:OpenAiStandardPrice[],actorId:number) {
    const rows=await tx.select().from(aiModels).for("update");
    let flagged=0;
    for(const row of rows){
      const latest=prices.find(price=>price.modelId===row.modelId);
      if(!latest || await isArchived(tx,row.modelId))continue;
      const current=await currentPrice(tx,row), reviews=await reviewsForModel(tx,row.modelId);
      const confirmation=await manualPriceConfirmation(tx,row,reviews);
      if(approvalStatus(row,current,reviews,confirmation,Date.now())!=="APPROVED" || !current)continue;
      const different=parseModelUsd(current.inputUsd)!==parseModelUsd(latest.inputUsd) || parseModelUsd(current.outputUsd)!==parseModelUsd(latest.outputUsd) ||
        (latest.cachedInputUsd!==null && current.cachedInputUsd!==null && parseModelUsd(current.cachedInputUsd)!==parseModelUsd(latest.cachedInputUsd));
      if(!different)continue;
      await tx.insert(aiModelPriceReviews).values({modelId:row.modelId,basePriceVersion:current.priceVersion,status:"PENDING",reasonCode:"PRICE_CHANGED",
        reasonDetail:OFFICIAL_PRICE_CHANGED,sourceUrl:OPENAI_STANDARD_PRICING_URL,checkedAt:new Date(),manualConditionsRequired:"공식 가격과 적용 조건을 직접 확인하고 다시 승인하세요."});
      await tx.update(aiModels).set({priceReviewRequired:1,revision:row.revision+1,updatedByStaffId:actorId,updatedAt:new Date()}).where(eq(aiModels.modelId,row.modelId));
      await audit(tx,actorId,"AI_MODEL_OFFICIAL_PRICE_CHANGED",row.modelId,{priceVersion:current.priceVersion});
      flagged++;
    }
    return flagged;
}

/** Store the official Standard lookup as an immutable, non-approved price version. */
export async function syncOfficialStandardPrices(prices:OpenAiStandardPrice[],actorId:number) {
  if(!Array.isArray(prices)||!Number.isSafeInteger(actorId)||actorId<1)fail();
  return db.transaction(async tx=>{
    let updated=0;
    const rows=await tx.select().from(aiModels).for("update");
    for(const row of rows){
      const official=prices.find(item=>item.modelId===row.modelId);
      if(!official||await isArchived(tx,row.modelId))continue;
      const old=await currentPrice(tx,row);
      const same=Boolean(old&&old.inputUsd===official.inputUsd&&old.outputUsd===official.outputUsd&&old.cachedInputUsd===official.cachedInputUsd&&
        old.cacheStatus===(official.cacheStatus==="UNKNOWN"?"UNKNOWN":"PRICED")&&old.serviceTier==="default");
      if(same){if(row.priceReviewRequired)await tx.update(aiModels).set({priceReviewRequired:0,revision:row.revision+1,updatedByStaffId:actorId,updatedAt:new Date()}).where(eq(aiModels.modelId,row.modelId));continue;}
      const effectiveFrom=new Date(Math.max(Date.now(),old?.effectiveFrom.getTime()===undefined?Date.now():old.effectiveFrom.getTime()+1));
      if(old&&!old.effectiveUntil)await tx.update(aiModelPrices).set({approvalStatus:old.approvalStatus==="APPROVED"?"RETIRED":old.approvalStatus,effectiveUntil:effectiveFrom}).where(eq(aiModelPrices.priceVersion,old.priceVersion));
      const [created]=await tx.insert(aiModelPrices).values({modelId:row.modelId,inputUsd:official.inputUsd,cachedInputUsd:official.cachedInputUsd,
        cacheStatus:official.cacheStatus==="UNKNOWN"?"UNKNOWN":"PRICED",outputUsd:official.outputUsd,serviceTier:"default",
        conditionsText:"OpenAI 공식 Standard 가격표 자동 조회 · 단기 문맥 토큰 단가",sourceUrl:OPENAI_STANDARD_PRICING_URL,
        verifiedAt:new Date(),effectiveFrom,approvalStatus:"DRAFT",boundedRatesVerified:0}).$returningId();
      await tx.update(aiModels).set({currentPriceVersion:created.priceVersion,priceReviewRequired:0,revision:row.revision+1,updatedByStaffId:actorId,updatedAt:new Date()}).where(eq(aiModels.modelId,row.modelId));
      await audit(tx,actorId,"AI_MODEL_STANDARD_PRICE_SYNC",row.modelId,{priceVersion:created.priceVersion});updated++;
    }
    return updated;
  });
}

export async function updateManagedModel(input: Record<string, unknown>, actorId: number) {
  if (!idOk(input.modelId) || !revOk(input.revision) || !textOk(input.displayName,160) || !input.displayName.trim() ||
    !textOk(input.notes ?? "",5000) || typeof input.textVerified !== "boolean" || typeof input.enabled !== "boolean" ||
    typeof input.orderEnabled !== "boolean" || typeof input.translationEnabled !== "boolean" || !textOk(input.textSource ?? "",500) ||
    !(input.textVerifiedAt === null || dateOk(input.textVerifiedAt)) || !(input.shutdownAt === null || instant(input.shutdownAt))) fail();
  if (input.modelId !== LUNA_MODEL.id && input.textVerified &&
      (!input.textSource || !officialOpenAiSource(String(input.textSource)) || !input.textVerifiedAt || String(input.textVerifiedAt) > new Date().toISOString().slice(0,10))) {
    throw new ModelInputError("공식 OpenAI 모델 출처와 유효한 확인일을 입력해 주세요.");
  }
  const id = input.modelId, revision = input.revision;
  await db.transaction(async tx => {
    const row = await lockModel(tx,id,revision);
    const support = id === LUNA_MODEL.id
      ? confirmedLunaSupport(row, Date.now()) ?? { textVerified:row.textVerified, textSource:row.textSource, textVerifiedAt:row.textVerifiedAt }
      : {
      textVerified: input.textVerified ? 1 : 0, textSource: String(input.textSource ?? "") || null,
      textVerifiedAt: input.textVerifiedAt ? new Date(`${input.textVerifiedAt}T00:00:00Z`) : null,
    };
    const next = { ...row, ...support, displayName: String(input.displayName), notes: String(input.notes ?? "") || null,
      shutdownAt: input.shutdownAt ? instant(input.shutdownAt) : null, enabled: input.enabled ? 1 : 0,
      orderEnabled: input.orderEnabled ? 1 : 0, translationEnabled: input.translationEnabled ? 1 : 0 };
    if ((!row.enabled && next.enabled) || (!row.orderEnabled && next.orderEnabled) || (!row.translationEnabled && next.translationEnabled)) await requireActivatable(tx,next);
    await tx.update(aiModels).set({ ...next, revision: revision+1, updatedByStaffId: actorId, updatedAt: new Date() }).where(eq(aiModels.modelId,id));
    await audit(tx,actorId,"AI_MODEL_UPDATE",id);
  });
}

export async function setManagedModelEnabled(input: Record<string, unknown>, actorId: number) {
  if (!idOk(input.modelId) || !revOk(input.revision) || typeof input.enabled !== "boolean") fail();
  const id = input.modelId, revision = input.revision, enabled = input.enabled;
  await db.transaction(async tx => {
    const row = await lockModel(tx, id, revision);
    const support = enabled ? confirmedLunaSupport(row, Date.now()) : null;
    if (Boolean(row.enabled) === enabled && !support) return;
    if (enabled) await requireActivatable(tx, row);
    await tx.update(aiModels).set({ ...support, enabled: enabled ? 1 : 0, revision: revision + 1, updatedByStaffId: actorId, updatedAt: new Date() }).where(eq(aiModels.modelId, id));
    await audit(tx, actorId, "AI_MODEL_USE_UPDATE", id, { enabled });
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
    if (pending.some(review=>review.basePriceVersion!==row.currentPriceVersion || (review.reasonDetail!=="공식 문서의 통화, 단위 또는 적용 조건을 안전하게 확정하지 못했습니다." && !(review.reasonCode==="PRICE_CHANGED" && review.reasonDetail===OFFICIAL_PRICE_CHANGED)))) {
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
