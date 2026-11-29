import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { canManageMenu } from "@/lib/permissions";
import { parseQrOrderSettings } from "@/lib/qr-order-settings-model";
import { getQrOrderSettings, saveQrOrderSettings } from "@/lib/qr-order-settings";
import { isSameOriginQrRequest } from "@/lib/qr-visit-session";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const failure = (message: string, status: number) => Response.json({ success: false, message }, { status, headers });

async function getQrSettingsManager() {
  const staff = await getCurrentAdminStaff();
  return staff && canManageMenu(staff.role) ? staff : null;
}

export async function GET() {
  if (!await getQrSettingsManager()) return failure("QR 설정 관리 권한이 필요합니다.", 403);
  try {
    return Response.json({ success: true, settings: await getQrOrderSettings() }, { headers });
  } catch (error) {
    console.error("QR order settings read failed", error);
    return failure("QR 주문 설정을 불러오지 못했습니다.", 503);
  }
}

export async function PUT(request: Request) {
  if (!isSameOriginQrRequest(request)) return failure("동일 출처의 설정 요청이 필요합니다.", 403);
  const staff = await getQrSettingsManager();
  if (!staff) return failure("QR 설정 관리 권한이 필요합니다.", 403);
  const body = await request.json().catch(() => null);
  const parsed = parseQrOrderSettings(body);
  if (!parsed.success) return failure(parsed.message, 400);
  try {
    const settings = await saveQrOrderSettings(parsed.settings, staff.staffId);
    return Response.json({ success: true, settings }, { headers });
  } catch (error) {
    console.error("QR order settings save failed", error);
    return failure("QR 주문 설정을 저장하지 못했습니다.", 503);
  }
}
