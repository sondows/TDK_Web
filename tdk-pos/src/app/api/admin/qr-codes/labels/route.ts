import { requireQrNoticeManager } from "@/lib/qr-notice-admin-auth";
import { QR_LABEL_BATCH_MAX } from "@/lib/qr-label-print-job";
import { getQrLabelPrintSettings } from "@/lib/qr-label-print-settings";
import { qrLabelLayoutFits, qrLabelTableNo } from "@/lib/qr-label-print-model";
import { queryQrLabelPrintRows, qrLabelPrintCode, renderQrLabelPng } from "@/lib/qr-label-print-data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireQrNoticeManager();
  if ("error" in auth) return auth.error;
  const rawIds = new URL(request.url).searchParams.get("ids");
  const parts = rawIds?.split(",") ?? [];
  const ids = parts.map(value => /^\d+$/.test(value) ? Number(value) : Number.NaN);
  if (!rawIds || !ids.length || ids.length > QR_LABEL_BATCH_MAX || ids.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    return Response.json({ success: false, message: `QR 인쇄 대상은 1~${QR_LABEL_BATCH_MAX}개로 지정해 주세요.` }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  if (new Set(ids).size !== ids.length) return Response.json({ success: false, message: "중복 QR이 포함되어 전체 인쇄를 중단했습니다.", affectedQrCodeIds: [...new Set(ids)] }, { status: 400, headers: { "Cache-Control": "no-store" } });

  const [rows, settings] = await Promise.all([
    queryQrLabelPrintRows(ids),
    getQrLabelPrintSettings(),
  ]).catch(() => [null, null] as const);
  if (!rows || !settings) return Response.json({ success: false, message: "QR 인쇄 대상 또는 인쇄 설정을 확인하지 못해 전체 인쇄를 중단했습니다.", affectedQrCodeIds: ids }, { status: 503, headers: { "Cache-Control": "no-store" } });

  const rowsById = new Map(rows.map(row => [Number(row.qrCodeId), row]));
  const missingIds = ids.filter(id => !rowsById.has(id));
  const retiredIds = rows.filter(row => row.status === "RETIRED").map(row => Number(row.qrCodeId));
  const invalidIds = rows.filter(row => !["UNUSED", "IN_USE", "LOCKED", "RETIRED"].includes(row.status)).map(row => Number(row.qrCodeId));
  const blockedIds = [...new Set([...missingIds, ...retiredIds, ...invalidIds])];
  if (blockedIds.length) return Response.json({ success: false, message: "폐기·누락 또는 유효하지 않은 QR이 포함되어 전체 인쇄를 중단했습니다.", affectedQrCodeIds: blockedIds }, { status: 409, headers: { "Cache-Control": "no-store" } });

  const orderedRows = ids.map(id => rowsById.get(id)!);
  if (settings.format === "TABLE_NO") {
    const missingTableIds = orderedRows.filter(row => !qrLabelTableNo(row.tableNo, row.preparationTableNo)).map(row => Number(row.qrCodeId));
    if (missingTableIds.length) return Response.json({ success: false, message: "테이블 번호를 확인할 수 없는 QR이 포함되어 전체 인쇄를 중단했습니다.", affectedQrCodeIds: missingTableIds }, { status: 409, headers: { "Cache-Control": "no-store" } });
  }
  if (!qrLabelLayoutFits(settings.format, settings.adjustments[settings.format])) {
    return Response.json({ success: false, message: "인쇄 위치 보정값이 용지 영역을 벗어나 전체 인쇄를 중단했습니다." }, { status: 409, headers: { "Cache-Control": "no-store" } });
  }

  const pngResults = await Promise.allSettled(orderedRows.map(row => renderQrLabelPng(row.identifier)));
  const failedIds = pngResults.flatMap((result, index) => result.status === "rejected" ? [Number(orderedRows[index].qrCodeId)] : []);
  if (failedIds.length) return Response.json({ success: false, message: "QR 이미지 생성에 실패한 항목이 있어 전체 인쇄를 중단했습니다.", affectedQrCodeIds: failedIds }, { status: 503, headers: { "Cache-Control": "no-store" } });

  const codes = orderedRows.map((row, index) => qrLabelPrintCode(row, (pngResults[index] as PromiseFulfilledResult<Buffer>).value));
  return Response.json({ success: true, codes, settings }, { headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
