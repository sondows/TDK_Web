export const QR_LABEL_FORMATS = ["QR_ONLY", "TABLE_NO"] as const;
export type QrLabelFormat = typeof QR_LABEL_FORMATS[number];

export type QrLabelAdjustment = { xTenthMm: number; yTenthMm: number };
export type QrLabelPrintSettings = {
  revision: number;
  format: QrLabelFormat;
  adjustments: Record<QrLabelFormat, QrLabelAdjustment>;
};

export const DEFAULT_QR_LABEL_PRINT_SETTINGS: QrLabelPrintSettings = {
  revision: 0,
  format: "QR_ONLY",
  adjustments: {
    QR_ONLY: { xTenthMm: 0, yTenthMm: 0 },
    TABLE_NO: { xTenthMm: 0, yTenthMm: 0 },
  },
};

export const QR_LABEL_SHEET_MM = 40;
export const QR_LABEL_QR_SIZE_MM: Record<QrLabelFormat, number> = { QR_ONLY: 35, TABLE_NO: 35 };
export const QR_LABEL_DEFAULT_SIZE_MM = 38;
export const QR_LABEL_MIN_SIZE_MM = 20;
export const QR_LABEL_MAX_SIZE_MM = 40;
export const QR_LABEL_SIZE_STORAGE_KEY = "tdk:qr-label-size-mm:v1";
export const QR_LABEL_OFFSET_X_STORAGE_KEY = "tdk:qr-label-offset-x-mm:v1";
export const QR_LABEL_OFFSET_Y_STORAGE_KEY = "tdk:qr-label-offset-y-mm:v1";
export const QR_LABEL_OFFSET_MIN_MM = -3;
export const QR_LABEL_OFFSET_MAX_MM = 3;

export function parseQrLabelOffsetMm(value: string | null | undefined): number {
  if (value == null || !/^-?\d+(?:\.\d+)?$/.test(value)) return 0;
  const offset = Number(value);
  return Number.isFinite(offset) && offset >= QR_LABEL_OFFSET_MIN_MM && offset <= QR_LABEL_OFFSET_MAX_MM
    && Number.isInteger(offset * 2) ? offset || 0 : 0;
}

export function qrLabelPositionFits(sizeMm: number, xMm: number, yMm: number): boolean {
  return isQrLabelSizeMm(sizeMm) && [xMm, yMm].every(value => Number.isFinite(value)
    && value >= QR_LABEL_OFFSET_MIN_MM && value <= QR_LABEL_OFFSET_MAX_MM && Number.isInteger(value * 2)
    && sizeMm + 2 * Math.abs(value) <= QR_LABEL_SHEET_MM);
}
export const QR_LABEL_MAX_OFFSET_TENTH_MM = 25;

export function isQrLabelSizeMm(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= QR_LABEL_MIN_SIZE_MM && Number(value) <= QR_LABEL_MAX_SIZE_MM;
}

export function parseQrLabelSizeInput(value: string): number | null {
  if (!/^(?:2[0-9]|3[0-9]|40)$/.test(value)) return null;
  const size = Number(value);
  return isQrLabelSizeMm(size) ? size : null;
}

export function parseQrLabelSizeMm(value: string | null | undefined): number {
  if (value == null) return QR_LABEL_DEFAULT_SIZE_MM;
  return parseQrLabelSizeInput(value) ?? QR_LABEL_DEFAULT_SIZE_MM;
}

export function restoreQrLabelSize(storage: Pick<Storage, "getItem" | "setItem">): number {
  const stored = storage.getItem(QR_LABEL_SIZE_STORAGE_KEY);
  const size = parseQrLabelSizeMm(stored);
  if (stored !== String(size)) storage.setItem(QR_LABEL_SIZE_STORAGE_KEY, String(size));
  return size;
}

export function rememberQrLabelSize(storage: Pick<Storage, "setItem">, size: number): void {
  if (!isQrLabelSizeMm(size)) throw new Error("QR 크기는 20~40mm 정수만 저장할 수 있습니다.");
  storage.setItem(QR_LABEL_SIZE_STORAGE_KEY, String(size));
}

export function isQrLabelFormat(value: unknown): value is QrLabelFormat {
  return value === "QR_ONLY" || value === "TABLE_NO";
}

export function isQrLabelAdjustment(value: unknown): value is QrLabelAdjustment {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const adjustment = value as Record<string, unknown>;
  return Number.isSafeInteger(adjustment.xTenthMm)
    && Number.isSafeInteger(adjustment.yTenthMm)
    && Math.abs(Number(adjustment.xTenthMm)) <= QR_LABEL_MAX_OFFSET_TENTH_MM
    && Math.abs(Number(adjustment.yTenthMm)) <= QR_LABEL_MAX_OFFSET_TENTH_MM;
}

export function isQrLabelPrintSettings(value: unknown): value is QrLabelPrintSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const settings = value as Record<string, unknown>;
  if (!Number.isSafeInteger(settings.revision) || Number(settings.revision) < 0 || !isQrLabelFormat(settings.format)) return false;
  if (!settings.adjustments || typeof settings.adjustments !== "object" || Array.isArray(settings.adjustments)) return false;
  const adjustments = settings.adjustments as Record<string, unknown>;
  return isQrLabelAdjustment(adjustments.QR_ONLY) && isQrLabelAdjustment(adjustments.TABLE_NO);
}

export function parseQrLabelPrintSettings(value: string | null | undefined): QrLabelPrintSettings {
  if (value == null) return DEFAULT_QR_LABEL_PRINT_SETTINGS;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!isQrLabelPrintSettings(parsed)) throw new Error("Invalid QR label print settings");
    return parsed;
  } catch {
    throw new Error("QR 라벨 출력 설정을 안전하게 읽을 수 없습니다.");
  }
}

export function qrLabelLayoutFits(format: QrLabelFormat, adjustment: QrLabelAdjustment): boolean {
  if (!isQrLabelAdjustment(adjustment)) return false;
  const qrSize = QR_LABEL_QR_SIZE_MM[format];
  const textHeight = format === "TABLE_NO" ? 2.8 : 0;
  const gap = format === "TABLE_NO" ? 0.7 : 0;
  const contentWidth = qrSize;
  const contentHeight = qrSize + textHeight + gap;
  const xOffset = adjustment.xTenthMm / 10;
  const yOffset = adjustment.yTenthMm / 10;
  return Math.abs(xOffset) + contentWidth / 2 <= QR_LABEL_SHEET_MM / 2
    && Math.abs(yOffset) + contentHeight / 2 <= QR_LABEL_SHEET_MM / 2;
}

export function formatQrLabelOffset(tenthMm: number): string {
  const mm = tenthMm / 10;
  return `${mm > 0 ? "+" : ""}${mm.toFixed(1)}`;
}

export function qrLabelPrintCss(format: QrLabelFormat, multiPage = false, qrSizeMm = QR_LABEL_QR_SIZE_MM[format]): string {
  const screenRules = ".qr-label-print-root:not(.qr-label-preview){position:fixed;left:-10000px;top:0}"
  const pageRules = multiPage
    ? "html,body{height:auto!important;overflow:visible!important}html body>.qr-label-print-root.qr-label-print-job,html body>.qr-label-print-root.qr-label-print-job *{visibility:visible!important}.qr-label-print-job{position:static!important;display:block!important;box-sizing:border-box!important;width:40mm!important;height:auto!important;inset:auto!important;overflow:visible!important}.qr-label-print-job-page{display:block!important;box-sizing:border-box!important;width:40mm!important;height:40mm!important;overflow:hidden!important;break-after:page!important;break-inside:avoid!important}.qr-label-print-job-page:last-child{break-after:auto!important}.qr-label-print-job-page>.qr-label-print-root{position:relative!important;inset:auto!important;break-after:auto!important}"
    : "";
  return `${screenRules}@media print{@page{size:40mm 40mm;margin:0}html,body{box-sizing:border-box!important;width:40mm!important;height:40mm!important;overflow:hidden!important;margin:0!important;padding:0!important;background:#fff!important}body>*:not(.qr-label-print-root){display:none!important}body *{visibility:hidden!important;box-shadow:none!important}.qr-label-print-root,.qr-label-print-root *{visibility:visible!important}.qr-label-print-root{display:flex!important;position:fixed!important;inset:0 auto auto 0!important;box-sizing:border-box!important;width:40mm!important;height:40mm!important;align-items:center!important;justify-content:center!important;overflow:hidden!important;margin:0!important;padding:0!important;border:0!important;background:#fff!important}.qr-label-print-content{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:.7mm!important}.qr-label-print-qr{display:block!important;flex:none!important;width:${qrSizeMm}mm!important;height:${qrSizeMm}mm!important;object-fit:contain!important}.qr-label-print-table{display:block!important;margin:0!important;padding:0!important;color:#000!important;font-family:Arial,sans-serif!important;font-size:2.4mm!important;font-weight:700!important;line-height:2.8mm!important}.qr-label-print-only{display:${format === "TABLE_NO" ? "none" : "flex"}!important}.qr-label-print-with-table{display:${format === "TABLE_NO" ? "flex" : "none"}!important}${pageRules}}`;
}

export function qrLabelTableNo(currentTableNo: string | null | undefined, preparationTableNo: string | null | undefined) {
  return preparationTableNo || currentTableNo || null;
}
