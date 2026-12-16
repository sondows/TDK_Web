import { requireQrNoticeManager } from "@/lib/qr-notice-admin-auth";
import { queryQrLabelPrintRows, qrLabelPrintCode, renderQrLabelPng } from "@/lib/qr-label-print-data";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ qrCodeId: string }> }) {
  const auth = await requireQrNoticeManager();
  if ("error" in auth) return auth.error;
  const id = Number((await params).qrCodeId);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ success: false, message: "QR 식별자가 올바르지 않습니다." }, { status: 404 });

  const [row] = await queryQrLabelPrintRows([id]);
  if (!row) return Response.json({ success: false, message: "QR을 찾을 수 없습니다." }, { status: 404 });
  if (row.status === "RETIRED") return Response.json({ success: false, message: "폐기된 QR은 인쇄할 수 없습니다." }, { status: 409 });

  try {
    const png = await renderQrLabelPng(row.identifier);
    const code = qrLabelPrintCode(row, png);
    return Response.json({ success: true, code: { qrCodeId: code.qrCodeId, managementNumber: code.managementNumber,
      targetType: code.targetType, status: code.status, tableNo: code.tableNo, preparationTableNo: code.preparationTableNo }, qrDataUrl: code.qrDataUrl },
    { headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return Response.json({ success: false, message: "QR 이미지 생성에 실패했습니다." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
