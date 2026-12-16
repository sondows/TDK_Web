import "server-only";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { adminSecurityOwners, aiModelPrices, programTrustTokens, staff, staffSessions, systemSettings } from "@/db/schema";
import { getAiSettingsForCallInTransaction } from "@/lib/ai-settings";
import { getManagedCallPolicyInTransaction } from "@/lib/ai-model-management";
import { ADMIN_AI_OUTPUT_TOKEN_LIMIT, ADMIN_AI_SETTING_KEYS, decodeAdminAiSettings } from "@/lib/admin-ai-settings-model";
import { ADMIN_SESSION_COOKIE_NAME, ADMIN_SESSION_MAX_AGE_SECONDS, getCurrentAdminStaff } from "@/lib/admin-auth";
import { hashSessionToken } from "@/lib/auth";
import type { AdminAiCallPurpose, AiCallPurpose } from "@/lib/ai-call-purpose";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type ApprovedCostContext = { modelId: string; outputTokenBound: number; keyGeneration: number; priceVersion: number; modelRevision: number; inputUsd: string; outputUsd: string; cachedInputUsd?: string | null; cacheWrite30mUsd?: string | null; cacheWriteCondition?: string | null; cacheStatus?: "PRICED" | "UNSUPPORTED" | "UNKNOWN"; chargesVerified?: boolean };

/** Reuse the customer provider's settings/model/price/caps/key-generation lock order. */
export async function getCustomerCostContext(tx: Tx, purpose: "ORDER" | "TRANSLATION"): Promise<ApprovedCostContext> {
  const { settings } = await getAiSettingsForCallInTransaction(tx);
  const modelId = purpose === "ORDER" ? settings.orderModel : settings.translationModel;
  const enabled = purpose === "ORDER" ? settings.orderEnabled : settings.translationEnabled;
  const outputTokenBound = purpose === "ORDER" ? settings.orderTokens : settings.translationTokens;
  if (!enabled || !modelId) throw new Error("PURPOSE_DISABLED_OR_MODEL_UNSET");
  return getApprovedModelCostContext(tx, modelId, purpose, outputTokenBound);
}

async function getApprovedModelCostContext(tx: Tx, modelId: string, purpose: AiCallPurpose, outputTokenBound: number): Promise<ApprovedCostContext> {
  // Use this only as a hint. The model policy takes model -> caps -> key locks,
  // the same order used when approving a model; the generation is confirmed
  // with a locking read after that policy has acquired the key lock.
  const [key] = await tx.select({ settingValue: systemSettings.settingValue }).from(systemSettings).where(eq(systemSettings.settingKey, "api_openai_v1_meta")).limit(1);
  let keyGeneration: number;
  try { keyGeneration = JSON.parse(key?.settingValue ?? "null")?.keyGeneration; } catch { throw new Error("KEY_UNCONFIRMED"); }
  if (!Number.isSafeInteger(keyGeneration) || keyGeneration < 0) throw new Error("KEY_UNCONFIRMED");
  const policy = await getManagedCallPolicyInTransaction(tx, { modelId, purpose, keyGeneration });
  if (!policy.allowed || !policy.priceVersion || policy.modelRevision === null || !policy.inputUsd || !policy.outputUsd) throw new Error("PRICE_OR_MODEL_UNAPPROVED");
  const [lockedKey] = await tx.select({ settingValue: systemSettings.settingValue }).from(systemSettings).where(eq(systemSettings.settingKey, "api_openai_v1_meta")).limit(1).for("update");
  try {
    const current = JSON.parse(lockedKey?.settingValue ?? "null");
    if (!current || current.enabled !== true || !Number.isInteger(current.parts) || current.parts < 1 || current.parts > 4 || current.keyGeneration !== keyGeneration) throw new Error();
  } catch { throw new Error("KEY_UNCONFIRMED"); }
  const [price] = await tx.select({ currency: aiModelPrices.currency, unitTokens: aiModelPrices.unitTokens, cacheWrite30mUsd: aiModelPrices.cacheWrite30mUsd, cacheWriteCondition: aiModelPrices.cacheWriteCondition }).from(aiModelPrices)
    .where(and(eq(aiModelPrices.modelId, modelId), eq(aiModelPrices.priceVersion, policy.priceVersion))).for("update");
  if (!price || price.currency !== "USD" || price.unitTokens !== 1000000) throw new Error("PRICE_UNIT_UNSUPPORTED");
  return { modelId, outputTokenBound, keyGeneration, priceVersion: policy.priceVersion, modelRevision: policy.modelRevision, inputUsd: policy.inputUsd, outputUsd: policy.outputUsd, cachedInputUsd: policy.cachedInputUsd, cacheWrite30mUsd: price.cacheWrite30mUsd, cacheWriteCondition: price.cacheWriteCondition, cacheStatus: policy.cacheStatus ?? undefined, chargesVerified: true };
}

/** Server-authenticated, transaction-locked administrator context; never transport authority. */
export async function getAdminCostContext(tx: Tx, purpose: AdminAiCallPurpose, actorStaffId: number | null): Promise<ApprovedCostContext> {
  if (purpose !== "ADMIN_TRANSLATION" && purpose !== "ADMIN_DESCRIPTION_GENERATION") throw new Error("ADMIN_PURPOSE_INVALID");
  const member = await getCurrentAdminStaff();
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!member || !token || member.staffId !== actorStaffId) throw new Error("ADMIN_AUTH_REQUIRED");
  const [session] = await tx.select({ staffId: staffSessions.staffId, trustTokenId: staffSessions.trustTokenId }).from(staffSessions).where(and(
    eq(staffSessions.sessionTokenHash, hashSessionToken(token)), eq(staffSessions.sessionType, "ADMIN"), eq(staffSessions.status, "ACTIVE"),
    gt(staffSessions.loggedInAt, sql`DATE_SUB(NOW(), INTERVAL ${sql.raw(String(ADMIN_SESSION_MAX_AGE_SECONDS))} SECOND)`), lte(staffSessions.loggedInAt, sql`NOW()`),
  )).limit(1).for("update");
  if (!session || session.staffId !== member.staffId || !session.trustTokenId ||
      session.trustTokenId !== (member as typeof member & { trustTokenId?: number | null }).trustTokenId) throw new Error("ADMIN_AUTH_REQUIRED");
  const [person] = await tx.select().from(staff).where(eq(staff.staffId, member.staffId)).limit(1).for("update");
  const [owner] = await tx.select().from(adminSecurityOwners).where(eq(adminSecurityOwners.staffId, member.staffId)).limit(1).for("update");
  const [trust] = await tx.select().from(programTrustTokens).where(and(eq(programTrustTokens.tokenId, session.trustTokenId), eq(programTrustTokens.program, "ADM"))).limit(1).for("update");
  if (!person || person.isActive !== 1 || person.adminEnabled !== 1 || person.terminatedAt || person.staffCode === "000" || !owner || !trust || trust.revokedAt) throw new Error("ADMIN_AUTH_REQUIRED");
  const [enroller] = await tx.select().from(staff).where(eq(staff.staffId, trust.enrolledByStaffId)).limit(1).for("update");
  if (!enroller || enroller.isActive !== 1 || enroller.adminEnabled !== 1 || enroller.terminatedAt || enroller.staffCode === "000") throw new Error("ADMIN_AUTH_REQUIRED");
  // Lock individual existing keys and their gaps. No administrator settings are
  // written by this function and missing keys decode to OFF.
  const rows = [];
  for (const key of ADMIN_AI_SETTING_KEYS) {
    const [row] = await tx.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue }).from(systemSettings).where(eq(systemSettings.settingKey, key)).limit(1).for("update");
    if (row) rows.push(row);
  }
  const settings = decodeAdminAiSettings(rows);
  const modelId = purpose === "ADMIN_TRANSLATION" ? settings.translationModel : settings.descriptionModel;
  if (!settings.enabled || !modelId || !(purpose === "ADMIN_TRANSLATION" ? settings.translationEnabled : settings.descriptionEnabled)) throw new Error("ADMIN_AI_DISABLED_OR_MODEL_UNSET");
  // Provider transport remains disabled until the same limit is enforced in its request.
  return getApprovedModelCostContext(tx, modelId, purpose, ADMIN_AI_OUTPUT_TOKEN_LIMIT);
}
