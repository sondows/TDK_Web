import { getCurrentAdminStaff, requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { getAiCostDashboard, saveAiMonthlyBudgets } from "@/lib/ai-cost-dashboard";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { getOpenAiCostsResult, refreshOpenAiCostsMock } from "@/lib/openai-costs-refresh";
import { saveAiDailyBudget } from "@/lib/ai-daily-cost";
import { getAiUsageSummary } from "@/lib/ai-usage-summary";

export const dynamic = "force-dynamic";
export async function GET(request?: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const denied = await requireOwnerSecurityAccess();
    if (denied) return denied;
    if (!await getCurrentAdminStaff()) return Response.json({ success: false }, { status: 401, headers });
    if (request && new URL(request.url).searchParams.get("view") === "usage") {
      return Response.json({ success: true, ...await getAiUsageSummary() }, { headers });
    }
    const [dashboard,openAi] = await Promise.all([getAiCostDashboard(),getOpenAiCostsResult()]);
    return Response.json({ success: true, ...dashboard, openAi }, { headers });
  } catch { return Response.json({ success: false, message: "사용 현황을 불러오지 못했습니다." }, { status: 503, headers }); }
}
export async function POST(request:Request) {
  const headers = { "Cache-Control":"no-store" };
  try {
    const denied = await requireOwnerSecurityAccess(); if (denied) return denied;
    const actor = await getCurrentAdminStaff(); if (!actor) return Response.json({success:false},{status:401,headers});
    const protocol = new URL(request.headers.get("origin") ?? "").protocol;
    if (!isSameOriginRequest(request) || !((protocol === "https:" && hasVerifiedExternalHttpsIngress(request.headers)) || (protocol === "http:" && hasVerifiedLocalDevelopmentIngress(request.headers)))) return Response.json({success:false},{status:403,headers});
    const transport = (globalThis as typeof globalThis & { __costsTestTransport?: (path:string,authorization:string)=>Promise<Response> }).__costsTestTransport;
    if (process.env.NODE_ENV !== "test" || !transport) return Response.json({success:false,message:"실제 OpenAI 비용 조회는 별도 승인 후 사용할 수 있습니다."},{status:503,headers});
    return Response.json({success:true,openAi:await refreshOpenAiCostsMock(transport,actor.staffId)},{headers});
  } catch { return Response.json({success:false,message:"비용 조회에 실패했습니다. 기존 결과는 유지됩니다."},{status:503,headers}); }
}
export async function PUT(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const denied = await requireOwnerSecurityAccess(); if (denied) return denied;
    const actor = await getCurrentAdminStaff(); if (!actor) return Response.json({ success: false }, { status: 401, headers });
    const protocol = new URL(request.headers.get("origin") ?? "").protocol;
    if (!isSameOriginRequest(request) || !((protocol === "https:" && hasVerifiedExternalHttpsIngress(request.headers)) || (protocol === "http:" && hasVerifiedLocalDevelopmentIngress(request.headers)))) return Response.json({ success: false }, { status: 403, headers });
    const body = await request.json() as { period?: string; changes?: Parameters<typeof saveAiMonthlyBudgets>[1]; daily?: Parameters<typeof saveAiDailyBudget>[0] };
    if (!body || (body.daily !== undefined) === (body.changes !== undefined)) return Response.json({ success: false }, { status: 400, headers });
    if (body.daily !== undefined) await saveAiDailyBudget(body.daily,actor.staffId);
    else {
      if (!Array.isArray(body.changes) || typeof body.period !== "string") return Response.json({ success: false }, { status: 400, headers });
      await saveAiMonthlyBudgets(body.period, body.changes, actor.staffId);
    }
    const [dashboard,openAi] = await Promise.all([getAiCostDashboard(),getOpenAiCostsResult()]);
    return Response.json({ success: true, ...dashboard, openAi }, { headers });
  } catch (error) { return Response.json({ success: false, message: "예산을 저장하지 못했습니다. 최신 값과 정산·예약 금액을 확인해 주세요." }, { status: error instanceof Error && ["BUDGET_CONFLICT", "BUDGET_BELOW_COMMITTED"].includes(error.message) ? 409 : 400, headers }); }
}
