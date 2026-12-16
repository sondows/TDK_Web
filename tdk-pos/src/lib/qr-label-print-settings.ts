import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, staff, systemSettings } from "@/db/schema";
import {
  DEFAULT_QR_LABEL_PRINT_SETTINGS,
  isQrLabelPrintSettings,
  parseQrLabelPrintSettings,
  qrLabelLayoutFits,
  type QrLabelPrintSettings,
} from "@/lib/qr-label-print-model";

const settingKey = "qr_label_print_v1";
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class QrLabelPrintSettingsConflict extends Error {}
export class QrLabelPrintSettingsInputError extends Error {}

export type QrLabelPrintSettingsState = QrLabelPrintSettings & {
  updatedAt: Date | null;
  updatedByStaffId: number | null;
  updatedByName: string | null;
};

function validateSettings(value: unknown): QrLabelPrintSettings {
  if (!isQrLabelPrintSettings(value)
    || !qrLabelLayoutFits("QR_ONLY", value.adjustments.QR_ONLY)
    || !qrLabelLayoutFits("TABLE_NO", value.adjustments.TABLE_NO)) {
    throw new QrLabelPrintSettingsInputError("QR 라벨 출력 형식과 위치 보정값을 확인해 주세요.");
  }
  return value;
}

export async function getQrLabelPrintSettings(): Promise<QrLabelPrintSettingsState> {
  const [row] = await db.select({ settingValue: systemSettings.settingValue, updatedAt: systemSettings.updatedAt,
    updatedByStaffId: systemSettings.updatedByStaffId, updatedByName: staff.name })
    .from(systemSettings).leftJoin(staff, eq(staff.staffId, systemSettings.updatedByStaffId))
    .where(eq(systemSettings.settingKey, settingKey)).limit(1);
  const settings = parseQrLabelPrintSettings(row?.settingValue);
  return { ...settings, updatedAt: row?.updatedAt ?? null, updatedByStaffId: row?.updatedByStaffId ?? null,
    updatedByName: row?.updatedByName ?? null };
}

async function getSettingsInTransaction(tx: Transaction): Promise<QrLabelPrintSettings> {
  const [row] = await tx.select({ settingValue: systemSettings.settingValue }).from(systemSettings)
    .where(eq(systemSettings.settingKey, settingKey));
  return parseQrLabelPrintSettings(row?.settingValue);
}

export async function saveQrLabelPrintSettings(input: { settings: unknown; revision: unknown }, actorId: number) {
  if (!Number.isSafeInteger(input.revision) || Number(input.revision) < 0) {
    throw new QrLabelPrintSettingsInputError("출력 설정 버전을 확인해 주세요.");
  }
  const requested = validateSettings(input.settings);
  const revision = Number(input.revision);
  if (requested.revision !== revision) throw new QrLabelPrintSettingsInputError("출력 설정 버전이 일치하지 않습니다.");
  await db.transaction(async tx => {
    await tx.insert(systemSettings).values({ settingKey, settingValue: JSON.stringify(DEFAULT_QR_LABEL_PRINT_SETTINGS) })
      .onDuplicateKeyUpdate({ set: { settingValue: sql`${systemSettings.settingValue}` } });
    const [locked] = await tx.select({ settingKey: systemSettings.settingKey }).from(systemSettings)
      .where(eq(systemSettings.settingKey, settingKey)).for("update");
    if (!locked) throw new Error("QR label print settings lock was not acquired");
    const current = await getSettingsInTransaction(tx);
    if (revision !== current.revision) {
      throw new QrLabelPrintSettingsConflict("다른 관리자가 출력 설정을 변경했습니다. 최신 설정을 다시 불러와 주세요.");
    }
    const comparableCurrent = { format: current.format, adjustments: current.adjustments };
    const comparableRequested = { format: requested.format, adjustments: requested.adjustments };
    const sameAdjustment = (format: "QR_ONLY" | "TABLE_NO") =>
      comparableCurrent.adjustments[format].xTenthMm === comparableRequested.adjustments[format].xTenthMm
      && comparableCurrent.adjustments[format].yTenthMm === comparableRequested.adjustments[format].yTenthMm;
    if (comparableCurrent.format === comparableRequested.format && sameAdjustment("QR_ONLY") && sameAdjustment("TABLE_NO")) return;

    const next = { ...comparableRequested, revision: current.revision + 1 };
    const updatedAt = new Date();
    const settingValue = JSON.stringify(next);
    if (settingValue.length > 255) throw new QrLabelPrintSettingsInputError("출력 설정 데이터가 저장 한도를 넘었습니다.");
    await tx.update(systemSettings).set({ settingValue, updatedByStaffId: actorId, updatedAt })
      .where(eq(systemSettings.settingKey, settingKey));
    await tx.insert(auditLogs).values({ staffId: actorId, actionType: "QR_LABEL_PRINT_SETTINGS_UPDATE",
      entityType: "QR_LABEL_PRINT_SETTINGS", description: JSON.stringify({ revision: next.revision, previous: comparableCurrent, next: comparableRequested }) });
  });
  return getQrLabelPrintSettings();
}
