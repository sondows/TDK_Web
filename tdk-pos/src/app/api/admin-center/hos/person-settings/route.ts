import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { readHosPersonSettings, saveHosPersonSettings } from "@/lib/hos-person-settings-store";

export const dynamic = "force-dynamic";

async function requireHosSettingsOwner() {
  const member = await getCurrentAdminStaff();
  if (!member) return { response: Response.json({ success: false, message: "ADM sign-in is required." }, { status: 401 }) };
  if (member.role !== "OWNER") return { response: Response.json({ success: false, message: "Only an ADM owner can manage HOS person settings." }, { status: 403 }) };
  return { member };
}

export async function GET() {
  const access = await requireHosSettingsOwner();
  if ("response" in access) return access.response;
  try {
    const settings = await readHosPersonSettings();
    return Response.json({ success: true, settings }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("ADM HOS person settings read failed", { code: (error as { code?: string }).code });
    return Response.json({ success: false, message: "HOS person settings are unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export async function PUT(request: Request) {
  const access = await requireHosSettingsOwner();
  if ("response" in access) return access.response;
  const body = await request.json().catch(() => null) as { settings?: unknown } | null;
  try {
    const settings = await saveHosPersonSettings(body?.settings, access.member.staffId);
    if (!settings) return Response.json({ success: false, message: "각 항목은 공백 없이 지정된 글자 수 이내로 입력해 주세요." }, { status: 400 });
    return Response.json({ success: true, settings }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("ADM HOS person settings save failed", { code: (error as { code?: string }).code });
    return Response.json({ success: false, message: "HOS 인원설정을 저장하지 못했습니다." },
      { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
