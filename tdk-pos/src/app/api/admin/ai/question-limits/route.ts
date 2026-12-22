import { getCurrentAdminStaff, requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { getQuestionDailyStatus, getQuestionLimits, saveQuestionLimits } from "@/lib/ai-question-limits";
import { validQuestionLimit } from "@/lib/ai-question-limit-model";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const denied = await requireOwnerSecurityAccess(); if (denied) return denied;
    if (!await getCurrentAdminStaff()) return Response.json({ success: false }, { status: 401, headers });
    const limits = await getQuestionLimits(), today = await getQuestionDailyStatus(limits);
    return Response.json({ success: true, limits, today, enforcement: "NOT_ENFORCED" }, { headers });
  } catch { return Response.json({ success: false, message: "질문 제한을 불러오지 못했습니다." }, { status: 503, headers }); }
}

export async function PUT(request: Request) {
  try {
    const denied = await requireOwnerSecurityAccess(); if (denied) return denied;
    const actor = await getCurrentAdminStaff(); if (!actor) return Response.json({ success: false }, { status: 401, headers });
    let secure = false;
    try {
      const protocol = new URL(request.headers.get("origin") ?? "").protocol;
      secure = isSameOriginRequest(request) && ((protocol === "https:" && hasVerifiedExternalHttpsIngress(request.headers)) || (protocol === "http:" && hasVerifiedLocalDevelopmentIngress(request.headers)));
    } catch { /* Invalid origin is denied. */ }
    if (!secure) return Response.json({ success: false }, { status: 403, headers });
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ success: false }, { status: 400, headers });
    const data = body as Record<string, unknown>;
    if (Object.keys(data).sort().join(",") !== "daily,revision,session" || !Number.isSafeInteger(data.revision) || Number(data.revision) < 0 || !validQuestionLimit(data.daily) || !validQuestionLimit(data.session)) return Response.json({ success: false }, { status: 400, headers });
    await saveQuestionLimits({ revision: Number(data.revision), daily: data.daily, session: data.session }, actor.staffId);
    return Response.json({ success: true, limits: await getQuestionLimits(), enforcement: "NOT_ENFORCED" }, { headers });
  } catch (error) {
    return Response.json({ success: false, message: "질문 제한을 저장하지 못했습니다." }, { status: error instanceof Error && error.message === "QUESTION_LIMIT_CONFLICT" ? 409 : 503, headers });
  }
}
