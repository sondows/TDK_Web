import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { requireQrNoticeManager } from "@/lib/qr-notice-admin-auth";
import { getQrLabelPrintSettings, QrLabelPrintSettingsConflict, QrLabelPrintSettingsInputError, saveQrLabelPrintSettings } from "@/lib/qr-label-print-settings";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

function secureWrite(request: Request) {
  if (!isSameOriginRequest(request)) return false;
  try {
    const protocol = new URL(request.headers.get("origin") ?? "").protocol;
    return (hasVerifiedExternalHttpsIngress(request.headers) && protocol === "https:")
      || (hasVerifiedLocalDevelopmentIngress(request.headers) && protocol === "http:");
  } catch { return false; }
}

function errorResponse(error: unknown) {
  const status = error instanceof QrLabelPrintSettingsConflict ? 409
    : error instanceof QrLabelPrintSettingsInputError ? 400 : 503;
  return Response.json({ success: false, message: status === 503 ? "QR 라벨 출력 설정을 처리하지 못했습니다." : (error as Error).message },
    { status, headers });
}

export async function GET() {
  try {
    const auth = await requireQrNoticeManager();
    if ("error" in auth) return auth.error;
    return Response.json({ success: true, settings: await getQrLabelPrintSettings() }, { headers });
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireQrNoticeManager();
    if ("error" in auth) return auth.error;
    if (!secureWrite(request)) return Response.json({ success: false, message: "안전한 동일 출처 연결이 필요합니다." }, { status: 403, headers });
    const body = await request.json().catch(() => null) as { settings?: unknown; revision?: unknown } | null;
    if (!body) return Response.json({ success: false, message: "출력 설정값을 확인해 주세요." }, { status: 400, headers });
    const settings = await saveQrLabelPrintSettings({ settings: body.settings, revision: body.revision }, auth.staff.staffId);
    return Response.json({ success: true, settings }, { headers });
  } catch (error) { return errorResponse(error); }
}
