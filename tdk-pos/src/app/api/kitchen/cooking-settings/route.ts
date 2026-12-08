import { getCurrentKdsStaff } from "@/lib/kds-auth";
import { setKdsDefaultBoilTime } from "@/lib/kds-cooking-settings";
import { isKdsPostCookTimerMinutes } from "@/lib/kds-model";

export async function PATCH(request: Request) {
  const staff = await getCurrentKdsStaff();
  if (!staff) return Response.json({ success: false, message: "KDS 로그인이 필요합니다." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !("defaultBoilTimeMinutes" in body) || Object.keys(body).length !== 1 ||
    !isKdsPostCookTimerMinutes(body.defaultBoilTimeMinutes)) {
    return Response.json({ success: false, message: "외부 끓임 기본 시간만 1~60분 범위에서 지정해 주세요." }, { status: 400 });
  }

  try {
    const cookingSettings = await setKdsDefaultBoilTime(body.defaultBoilTimeMinutes, staff.staffId);
    if (!cookingSettings) {
      return Response.json({ success: false, message: "현재 등록된 외부 끓임 시간 중에서 선택해 주세요." }, { status: 409 });
    }
    return Response.json({ success: true, cookingSettings }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ success: false, message: "외부 끓임 기본 시간을 저장하지 못했습니다." }, { status: 500 });
  }
}
