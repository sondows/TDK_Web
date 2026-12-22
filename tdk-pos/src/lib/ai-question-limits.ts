import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import type { RowDataPacket } from "mysql2";
import { auditLogs, systemSettings } from "@/db/schema";
import { decodeQuestionLimits, initialQuestionLimits, validQuestionLimit, type AiQuestionLimits } from "@/lib/ai-question-limit-model";

const key = "ai_question_limits_v1";
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function getQuestionLimits() {
  const [row] = await db.select({ value: systemSettings.settingValue }).from(systemSettings).where(eq(systemSettings.settingKey, key));
  return decodeQuestionLimits(row?.value);
}

/** Missing counter row means no admitted calls; database failures must propagate. */
export async function getQuestionDailyStatus(limits: AiQuestionLimits) {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 9 HOUR),'%Y-%m-%d') AS day_key,
    COALESCE((SELECT call_count FROM ai_question_daily_counts WHERE seoul_day=DATE(DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 9 HOUR))),0) AS used`);
  const day = String(rows[0]?.day_key), used = Number(rows[0]?.used);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isSafeInteger(used) || used < 0) throw new Error("QUESTION_STATUS_UNAVAILABLE");
  return { day, used, limit: limits.daily, remaining: limits.daily === null ? null : Math.max(0, limits.daily - used), configured: limits.daily !== null };
}

/** Call only within a transaction, and use the same lock for updates and call admission. */
export async function getQuestionLimitsForUpdate(tx: Tx) {
  const [row] = await tx.select({ value: systemSettings.settingValue }).from(systemSettings).where(eq(systemSettings.settingKey, key)).for("update");
  return decodeQuestionLimits(row?.value);
}

export async function saveQuestionLimits(input: { revision: number; daily: number | null; session: number | null }, actor: number) {
  if (!input || !Number.isSafeInteger(input.revision) || input.revision < 0 || !validQuestionLimit(input.daily) || !validQuestionLimit(input.session) || !Number.isSafeInteger(actor) || actor < 1) throw new Error("INVALID_QUESTION_LIMIT");
  await db.transaction(async tx => {
    await tx.insert(systemSettings).values({ settingKey: key, settingValue: JSON.stringify(initialQuestionLimits) }).onDuplicateKeyUpdate({ set: { settingValue: sql`${systemSettings.settingValue}` } });
    const current = await getQuestionLimitsForUpdate(tx);
    if (current.revision !== input.revision || !Number.isSafeInteger(current.revision + 1)) throw new Error("QUESTION_LIMIT_CONFLICT");
    if (current.daily === input.daily && current.session === input.session) return;
    const next = { revision: current.revision + 1, daily: input.daily, session: input.session };
    await tx.update(systemSettings).set({ settingValue: JSON.stringify(next), updatedByStaffId: actor, updatedAt: new Date() }).where(eq(systemSettings.settingKey, key));
    await tx.insert(auditLogs).values({ staffId: actor, actionType: "AI_QUESTION_LIMIT_UPDATE", entityType: "AI_SETTINGS", description: JSON.stringify({ before: current, after: next }) });
  });
}
