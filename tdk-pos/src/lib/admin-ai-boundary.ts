import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { aiModels, systemSettings } from "@/db/schema";
import { getCurrentAdminStaff, isDesignatedOwnerStaff } from "@/lib/admin-auth";
import { ADMIN_AI_SETTING_KEYS, decodeAdminAiSettings } from "@/lib/admin-ai-settings-model";
import type { AdminAiCallPurpose } from "@/lib/ai-call-purpose";

/** Read-only until the separate security and cost controls are ready. */
export async function getAdminAiSettings() {
  const rows = await db.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue })
    .from(systemSettings).where(inArray(systemSettings.settingKey, [...ADMIN_AI_SETTING_KEYS]));
  return decodeAdminAiSettings(rows);
}

async function prepareAdminAiExecution(purpose: AdminAiCallPurpose) {
  const staff = await getCurrentAdminStaff();
  const denied = (reason: string) => ({ allowed: false as const, authorizedContext: false as const, purpose, area: "ADMIN" as const, reason });
  if (!staff) return denied("AUTH_REQUIRED");
  // Owner designation is checked against the authenticated staff member, never client input.
  try {
    if (!await isDesignatedOwnerStaff(staff.staffId)) return denied("OWNER_REQUIRED");
    const settings = await getAdminAiSettings();
    if (!settings.enabled) return denied("ADMIN_AI_DISABLED");
    if (!(purpose === "ADMIN_TRANSLATION" ? settings.translationEnabled : settings.descriptionEnabled)) return denied("ADMIN_AI_DISABLED");
    const modelId = purpose === "ADMIN_DESCRIPTION_GENERATION" ? settings.descriptionModel : settings.translationModel;
    if (!modelId) return denied("ADMIN_AI_MODEL_UNSET");
    const [model] = await db.select().from(aiModels).where(eq(aiModels.modelId, modelId));
    if (!model || model.enabled !== 1 || model.shutdownAt && model.shutdownAt.getTime() <= Date.now()) return denied("ADMIN_AI_MODEL_UNAVAILABLE");
    // Context is not authority to reserve or transmit; the next safety stages remain disabled.
    return { allowed: false as const, authorizedContext: true as const, purpose, area: "ADMIN" as const,
      reason: "PAID_EXECUTION_SAFETY_NOT_READY" as const, staffId: staff.staffId, modelId };
  } catch { return denied("ADMIN_AI_AUTHORIZATION_UNAVAILABLE"); }
}

/** Future routes must call their fixed server-side boundary after normal request checks. */
export async function prepareAdminDescriptionGeneration() {
  return prepareAdminAiExecution("ADMIN_DESCRIPTION_GENERATION");
}
export async function prepareAdminTranslation() {
  return prepareAdminAiExecution("ADMIN_TRANSLATION");
}
