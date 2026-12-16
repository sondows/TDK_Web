import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiModelSafetyPolicy, auditLogs, staff, systemSettings } from "@/db/schema";
import { parseModelUsd } from "@/lib/ai-model-policy";

const cachedInputCapKey = "ai_model_cached_input_cap_v1";
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type ManagedPriceCaps = {
  maxInputUsd: string | null;
  maxCachedInputUsd: string | null;
  maxOutputUsd: string | null;
  revision: number;
  updatedAt: Date | null;
  updatedByStaffId: number | null;
  updatedByName: string | null;
};

export class SafetyPolicyConflict extends Error {}
export class SafetyPolicyValidationError extends Error {}

function rate(value: unknown): value is string | null {
  return value === null || typeof value === "string" && parseModelUsd(value) !== null;
}

function cachedRate(value: string | undefined): string | null {
  if (value === undefined) return null;
  try {
    const parsed = JSON.parse(value) as { value?: unknown };
    if (typeof parsed.value !== "string" || parseModelUsd(parsed.value) === null) throw new Error();
    return parsed.value;
  } catch {
    throw new Error("저장된 캐시 입력 상한을 안전하게 읽을 수 없습니다.");
  }
}

export async function getManagedPriceCapsInTransaction(tx: Transaction): Promise<ManagedPriceCaps> {
  const [policy] = await tx.select().from(aiModelSafetyPolicy).where(eq(aiModelSafetyPolicy.policyId, 1)).for("update");
  const [cached] = await tx.select({ settingValue: systemSettings.settingValue }).from(systemSettings)
    .where(eq(systemSettings.settingKey, cachedInputCapKey)).for("update");
  const [updatedBy] = policy?.updatedByStaffId ? await tx.select({ name:staff.name }).from(staff)
    .where(eq(staff.staffId, policy.updatedByStaffId)) : [];
  return { maxInputUsd: policy?.maxInputUsd ?? null, maxCachedInputUsd: cachedRate(cached?.settingValue),
    maxOutputUsd: policy?.maxOutputUsd ?? null, revision: policy?.revision ?? 0, updatedAt: policy?.updatedAt ?? null,
    updatedByStaffId: policy?.updatedByStaffId ?? null, updatedByName: updatedBy?.name ?? null };
}

export async function getManagedPriceCaps(): Promise<ManagedPriceCaps> {
  return db.transaction(tx => getManagedPriceCapsInTransaction(tx));
}

export async function saveManagedPriceCaps(input: { revision: unknown; maxInputUsd: unknown; maxCachedInputUsd: unknown; maxOutputUsd: unknown }, actorId: number) {
  if (!Number.isSafeInteger(input.revision) || Number(input.revision) < 0 || !rate(input.maxInputUsd) ||
      !rate(input.maxCachedInputUsd) || !rate(input.maxOutputUsd)) {
    throw new SafetyPolicyValidationError("최대 허용 단가를 확인해 주세요.");
  }
  const revision = Number(input.revision);
  await db.transaction(async tx => {
    await tx.insert(aiModelSafetyPolicy).values({ policyId: 1, maxInputUsd: null, maxOutputUsd: null })
      .onDuplicateKeyUpdate({ set: { revision: sql`${aiModelSafetyPolicy.revision}` } });
    const [locked] = await tx.select().from(aiModelSafetyPolicy).where(eq(aiModelSafetyPolicy.policyId, 1)).for("update");
    const [cachedRow] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, cachedInputCapKey)).for("update");
    const previous = { maxInputUsd: locked.maxInputUsd, maxCachedInputUsd: cachedRate(cachedRow?.settingValue), maxOutputUsd: locked.maxOutputUsd };
    if (revision !== locked.revision) throw new SafetyPolicyConflict("다른 관리자가 안전 상한을 변경했습니다. 최신 설정을 다시 불러와 주세요.");
    const next = { maxInputUsd: input.maxInputUsd as string | null, maxCachedInputUsd: input.maxCachedInputUsd as string | null,
      maxOutputUsd: input.maxOutputUsd as string | null };
    if (previous.maxInputUsd === next.maxInputUsd && previous.maxCachedInputUsd === next.maxCachedInputUsd && previous.maxOutputUsd === next.maxOutputUsd) return;

    const updatedAt = new Date();
    await tx.update(aiModelSafetyPolicy).set({ maxInputUsd: next.maxInputUsd, maxOutputUsd: next.maxOutputUsd,
      revision: revision + 1, updatedByStaffId: actorId, updatedAt }).where(eq(aiModelSafetyPolicy.policyId, 1));
    if (next.maxCachedInputUsd === null) {
      await tx.delete(systemSettings).where(eq(systemSettings.settingKey, cachedInputCapKey));
    } else {
      const settingValue = JSON.stringify({ value: next.maxCachedInputUsd });
      await tx.insert(systemSettings).values({ settingKey: cachedInputCapKey, settingValue, updatedByStaffId: actorId })
        .onDuplicateKeyUpdate({ set: { settingValue, updatedByStaffId: actorId, updatedAt } });
    }
    await tx.insert(auditLogs).values({ staffId: actorId, actionType: "AI_MODEL_SAFETY_CAP_UPDATE", entityType: "AI_MODEL",
      description: JSON.stringify({ revision: revision + 1, previous, next }) });
  });
  return getManagedPriceCaps();
}

export const managedPriceCapsConfigured = (caps: ManagedPriceCaps) =>
  caps.maxInputUsd !== null && caps.maxCachedInputUsd !== null && caps.maxOutputUsd !== null;
