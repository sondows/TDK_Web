import "server-only";

import { inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import {
  QR_ORDER_AUTH_ENABLED_KEY, QR_ORDER_END_TIME_KEY, QR_ORDER_MANUAL_ENABLED_KEY, QR_ORDER_START_TIME_KEY,
  QR_ORDER_TIME_MODE_KEY, DEFAULT_QR_ORDER_SETTINGS, inspectStoredQrOrderSettings, type QrOrderSettings,
} from "@/lib/qr-order-settings-model";

const settingKeys = [QR_ORDER_TIME_MODE_KEY, QR_ORDER_MANUAL_ENABLED_KEY, QR_ORDER_START_TIME_KEY,
  QR_ORDER_END_TIME_KEY, QR_ORDER_AUTH_ENABLED_KEY] as const;

export const qrOrderAuthModeLock = {
  query: "SELECT setting_value FROM system_settings WHERE setting_key = ? LOCK IN SHARE MODE",
  params: [QR_ORDER_AUTH_ENABLED_KEY],
};

export function qrOrderAuthModeMatches(rows: unknown, expected: boolean) {
  if (!Array.isArray(rows)) throw new Error("Invalid QR order authentication settings result");
  return rows[0] ? rows[0].setting_value === String(expected) : expected === DEFAULT_QR_ORDER_SETTINGS.authEnabled;
}

export async function getQrOrderSettings(): Promise<QrOrderSettings> {
  return (await getStoredQrOrderSettings()).settings;
}

export async function getStoredQrOrderSettings() {
  const rows = await db.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue })
    .from(systemSettings).where(inArray(systemSettings.settingKey, settingKeys));
  return inspectStoredQrOrderSettings(new Map(rows.map(row => [row.settingKey, row.settingValue])));
}

export async function saveQrOrderSettings(settings: QrOrderSettings, staffId: number): Promise<QrOrderSettings> {
  await db.transaction(async tx => {
    // Take the exclusive settings lock before touching attempts or the display state.
    const [previousAuth] = await tx.execute(sql`
      SELECT setting_value FROM system_settings WHERE setting_key = ${QR_ORDER_AUTH_ENABLED_KEY} FOR UPDATE
    `);
    const values: Array<[string, string]> = [
      [QR_ORDER_AUTH_ENABLED_KEY, String(settings.authEnabled)],
      [QR_ORDER_TIME_MODE_KEY, settings.timeMode],
      [QR_ORDER_MANUAL_ENABLED_KEY, String(settings.manualEnabled)],
      [QR_ORDER_START_TIME_KEY, settings.startTime],
      [QR_ORDER_END_TIME_KEY, settings.endTime],
    ];
    for (const [settingKey, settingValue] of values) {
      await tx.insert(systemSettings).values({ settingKey, settingValue, updatedByStaffId: staffId })
        .onDuplicateKeyUpdate({ set: { settingValue, updatedByStaffId: staffId, updatedAt: new Date() } });
    }
    if (!qrOrderAuthModeMatches(previousAuth, settings.authEnabled)) {
      await tx.execute(sql`
        UPDATE qr_order_auth_attempts SET state = 'BLOCKED'
        WHERE state IN ('PENDING','VERIFIED') AND expires_at > CURRENT_TIMESTAMP(3)
      `).catch(ignoreMissingAuthStorage);
      await tx.execute(sql`
        UPDATE tv_qr_auth_code_state
        SET code = NULL, issuance_id = NULL, expires_at = CURRENT_TIMESTAMP(3),
          state_version = state_version + 1, updated_at = CURRENT_TIMESTAMP(3)
        WHERE state_id = 1 AND expires_at > CURRENT_TIMESTAMP(3)
      `).catch(ignoreMissingAuthStorage);
    }
  });
  return settings;
}

function ignoreMissingAuthStorage(error: unknown) {
  const failure = error as { code?: string; cause?: { code?: string } };
  if ((failure.cause?.code ?? failure.code) !== "ER_NO_SUCH_TABLE") throw error;
}
