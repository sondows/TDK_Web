import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiModels, auditLogs, staff, systemSettings } from "@/db/schema";
import { AI_DEFAULTS, AI_MODEL_KEYS, AI_SETTING_KEYS, validStoredAiSettings, type AiSettings } from "@/lib/ai-settings-model";
import { getEnabledOpenAiModelContext } from "@/lib/openai-api-settings";
import { getManagedCallPolicyInTransaction, isManagedModelSelectableInTransaction } from "@/lib/ai-model-management";
import { ADMIN_AI_SETTING_KEYS, decodeAdminAiSettings } from "@/lib/admin-ai-settings-model";
import { modelSupportsReasoningEffort } from "@/lib/ai-reasoning-effort";

const metaKey = "ai_assistant_v1_meta";
const fieldKey = (key: string) => `ai_assistant_v1_${key}`;
const keys = [metaKey, ...AI_SETTING_KEYS.map(fieldKey)];
export class AiSettingsConflict extends Error {}
export class AiSettingsValidationError extends Error {}
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

function decode(rows: Array<{ settingKey: string; settingValue: string }>) {
  const values = new Map(rows.map(row => [row.settingKey, row.settingValue]));
  try {
    const revision = values.has(metaKey) ? JSON.parse(values.get(metaKey)!) : 0;
    if (!Number.isSafeInteger(revision) || revision < 0) throw new Error();
    const settings: Record<string, unknown> = { ...AI_DEFAULTS };
    for (const key of AI_SETTING_KEYS) if (values.has(fieldKey(key))) settings[key] = JSON.parse(values.get(fieldKey(key))!);
    if (!validStoredAiSettings(settings)) throw new Error();
    return { revision: Number(revision), settings };
  } catch { throw new Error("AI 설정을 안전하게 읽을 수 없습니다."); }
}

export async function getAiSettings() {
  const rows = await db.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue,
    updatedAt: systemSettings.updatedAt, updatedByStaffId: systemSettings.updatedByStaffId, updatedByName: staff.name })
    .from(systemSettings).leftJoin(staff, eq(staff.staffId, systemSettings.updatedByStaffId)).where(inArray(systemSettings.settingKey, keys));
  const result = decode(rows), metadata = rows.find(row => row.settingKey === metaKey);
  return { ...result, updatedAt: metadata?.updatedAt ?? null, updatedByStaffId: metadata?.updatedByStaffId ?? null, updatedByName: metadata?.updatedByName ?? null };
}

/** Locks the settings revision for the complete model-policy check and request-start boundary. */
export async function getAiSettingsForCallInTransaction(tx: Transaction) {
  // Lock the existing revision or its unique-key gap so a first save cannot race the call authorization.
  await tx.select({ settingKey: systemSettings.settingKey }).from(systemSettings).where(eq(systemSettings.settingKey, metaKey)).for("update");
  const rows = await tx.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue })
    .from(systemSettings).where(inArray(systemSettings.settingKey, keys)).for("update");
  const configuredOutput = {
    ORDER: rows.some(row => row.settingKey === fieldKey("orderTokens")),
    TRANSLATION: rows.some(row => row.settingKey === fieldKey("translationTokens")),
  };
  return { ...decode(rows), configuredOutput };
}

/** Customer availability uses verified model policy; budget enforcement remains separate. */
export async function getAiRuntimeSettings() {
  const { settings } = await getAiSettings();
  let apiReady = false;
  let orderAvailable = false;
  let policyReasons: string[] | null = null;
  let runtimeError = false;
  try {
    const context = await getEnabledOpenAiModelContext();
    apiReady = Boolean(context);
    if (context && settings.orderModel && process.env.DB_NAME === "TDK_POS" && process.env.NODE_ENV === "production") {
      const modelId = settings.orderModel;
      const policy = await db.transaction(tx => getManagedCallPolicyInTransaction(tx, { modelId, purpose:"ORDER", keyGeneration:context.keyGeneration }));
      const hasLimits=!settings.prepaidBilling&&(settings.dailyBudgetUsd!==null||settings.monthlyBudgetUsd!==null);
      const priceReady=policy.priceVersion!==null&&Boolean(policy.inputUsd&&policy.outputUsd)&&policy.cacheStatus!=="UNKNOWN"&&policy.cacheStatus!==null;
      const modelAvailable = policy.allowed && (!hasLimits||priceReady) && (policy.serviceTier===null||policy.serviceTier==="default");
      orderAvailable = settings.orderEnabled && modelAvailable;
      policyReasons = policy.allowed && !modelAvailable ? ["COST_UNCONFIRMED"] : policy.reasons;
    }
  } catch { runtimeError = true; /* Fail closed. */ }
  const customerPaidTestEnabled = process.env.DB_NAME === "TDK_POS_TEST" && process.env.NODE_ENV === "development" &&
    process.env.AI_ASSISTANT_PAID_CUSTOMER_TEST_ENABLED === "true";
  const productionEnvironment = process.env.DB_NAME === "TDK_POS" && process.env.NODE_ENV === "production";
  return { settings, apiReady, orderAvailable, translationAvailable: false, budgetEnforcementReady: true, customerPaidTestEnabled, productionEnvironment, policyReasons, runtimeError };
}

export async function saveAiSettings(settings: AiSettings, revision: number, actorId: number, adminOptions?: { descriptionEnabled: boolean; translationEnabled: boolean; descriptionModel?: string | null; translationModel?: string | null }, confirmOrderModel = false, confirmTranslationModel = false) {
  if (!validStoredAiSettings(settings)) throw new AiSettingsValidationError("AI 설정값을 확인해 주세요.");
  if (adminOptions && (typeof adminOptions.descriptionEnabled !== "boolean" || typeof adminOptions.translationEnabled !== "boolean")) throw new AiSettingsValidationError("관리자 AI 설정값을 확인해 주세요.");
  if (adminOptions && [adminOptions.descriptionModel, adminOptions.translationModel].some(value => value !== undefined && value !== null && (typeof value !== "string" || !/^[A-Za-z0-9_.:-]{1,160}$/.test(value)))) throw new AiSettingsValidationError("관리자 모델을 확인해 주세요.");
  await db.transaction(async tx => {
    await tx.insert(systemSettings).values({ settingKey: metaKey, settingValue: "0" })
      .onDuplicateKeyUpdate({ set: { settingValue: sql`${systemSettings.settingValue}` } });
    await tx.select({ key: systemSettings.settingKey }).from(systemSettings).where(eq(systemSettings.settingKey, metaKey)).for("update");
    const current = decode(await tx.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue })
      .from(systemSettings).where(inArray(systemSettings.settingKey, keys)));
    if (current.revision !== revision) throw new AiSettingsConflict("다른 관리자가 설정을 변경했습니다. 최신 설정을 다시 확인해 주세요.");
    let permissionChanged = false;
    for (const [confirmed, modelId, purpose] of [[confirmOrderModel,settings.orderModel,"ORDER"],[confirmTranslationModel,settings.translationModel,"TRANSLATION"]] as const) {
      if (!confirmed) continue;
      if (!modelId) throw new AiSettingsValidationError("사용할 AI 모델을 선택해 주세요.");
      const [model] = await tx.select().from(aiModels).where(eq(aiModels.modelId, modelId)).for("update");
      if (!model) throw new AiSettingsValidationError("등록된 모델을 선택해 주세요.");
      const needsPermission = purpose === "ORDER" ? !model.orderEnabled : !model.translationEnabled;
      if (needsPermission) {
        await tx.update(aiModels).set({ ...(purpose === "ORDER" ? {orderEnabled:1} : {translationEnabled:1}), revision:model.revision + 1, updatedByStaffId:actorId, updatedAt:new Date() }).where(eq(aiModels.modelId,model.modelId));
        permissionChanged = true;
      }
      if (!await isManagedModelSelectableInTransaction(tx, modelId, purpose))
        throw new AiSettingsValidationError("모델 사용 상태, 승인 가격과 API 접근을 확인해 주세요.");
      if (needsPermission) await tx.insert(auditLogs).values({ staffId:actorId, actionType:"AI_PURPOSE_MODEL_PERMISSION", entityType:"AI_MODEL", description:JSON.stringify({ modelId:model.modelId, purpose, enabled:true }) });
    }
    if (AI_MODEL_KEYS.some(key => settings[key] !== current.settings[key] && settings[key] !== null)) {
      for (const key of AI_MODEL_KEYS) {
        const modelId = settings[key];
        if (modelId === null || modelId === current.settings[key]) continue;
        const purpose = key === "orderModel" ? "ORDER" : "TRANSLATION";
        if (!await isManagedModelSelectableInTransaction(tx, modelId, purpose)) {
          throw new AiSettingsValidationError("현재 정책을 모두 충족하는 모델만 선택할 수 있습니다. 모델 목록과 승인 상태를 다시 확인해 주세요.");
        }
      }
    }
    const assistantModel = settings.orderModel;
    if (assistantModel && (assistantModel !== current.settings.orderModel || settings.orderReasoningEffort !== current.settings.orderReasoningEffort) &&
        !modelSupportsReasoningEffort(assistantModel, settings.orderReasoningEffort)) {
      throw new AiSettingsValidationError("선택한 모델이 지원하는 추론 수준을 선택해 주세요.");
    }
    const adminRows: Array<{ settingKey: string; settingValue: string }> = [];
    if (adminOptions) for (const settingKey of ADMIN_AI_SETTING_KEYS) {
      const [row] = await tx.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue }).from(systemSettings).where(eq(systemSettings.settingKey, settingKey)).for("update");
      if (row) adminRows.push(row);
    }
    const admin = adminOptions ? decodeAdminAiSettings(adminRows) : null;
    const modelsChanged = Boolean(adminOptions && admin && ((adminOptions.descriptionModel !== undefined && adminOptions.descriptionModel !== admin.descriptionModel) || (adminOptions.translationModel !== undefined && adminOptions.translationModel !== admin.translationModel)));
    if (adminOptions && admin && modelsChanged) for (const [modelId, previous, purpose] of [[adminOptions.descriptionModel, admin.descriptionModel, "ADMIN_DESCRIPTION_GENERATION"], [adminOptions.translationModel, admin.translationModel, "ADMIN_TRANSLATION"]] as const) {
      if (modelId !== undefined && modelId !== null && modelId !== previous && !await isManagedModelSelectableInTransaction(tx, modelId, purpose)) throw new AiSettingsValidationError("승인된 관리자 모델만 선택할 수 있습니다.");
    }
    const adminChanged = Boolean(adminOptions && admin && (modelsChanged || admin.descriptionEnabled !== adminOptions.descriptionEnabled || admin.translationEnabled !== adminOptions.translationEnabled));
    if (JSON.stringify(current.settings) === JSON.stringify(settings) && !adminChanged && !permissionChanged) return;
    for (const key of AI_SETTING_KEYS) {
      if (current.settings[key] === settings[key]) continue;
      const settingValue = JSON.stringify(settings[key]);
      await tx.insert(systemSettings).values({ settingKey: fieldKey(key), settingValue, updatedByStaffId: actorId })
        .onDuplicateKeyUpdate({ set: { settingValue, updatedByStaffId: actorId, updatedAt: new Date() } });
    }
    if (adminOptions && admin && adminChanged) for (const [index, value] of [[0, admin.descriptionEnabled !== adminOptions.descriptionEnabled || admin.translationEnabled !== adminOptions.translationEnabled ? adminOptions.descriptionEnabled || adminOptions.translationEnabled : admin.enabled], [3, adminOptions.descriptionEnabled], [4, adminOptions.translationEnabled], [1, adminOptions.descriptionModel === undefined ? admin.descriptionModel : adminOptions.descriptionModel], [2, adminOptions.translationModel === undefined ? admin.translationModel : adminOptions.translationModel]] as const) {
      const settingValue = JSON.stringify(value);
      await tx.insert(systemSettings).values({ settingKey: ADMIN_AI_SETTING_KEYS[index], settingValue, updatedByStaffId: actorId })
        .onDuplicateKeyUpdate({ set: { settingValue, updatedByStaffId: actorId, updatedAt: new Date() } });
    }
    await tx.update(systemSettings).set({ settingValue: String(current.revision + 1), updatedByStaffId: actorId, updatedAt: new Date() }).where(eq(systemSettings.settingKey, metaKey));
    await tx.insert(auditLogs).values({ staffId: actorId, actionType: "AI_SETTINGS_UPDATE", entityType: "AI_SETTINGS", description: "SUCCESS" });
  });
}
