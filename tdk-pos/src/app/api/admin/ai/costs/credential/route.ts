import { getCurrentAdminStaff, requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { getCostsCredentialState, saveCostsCredential } from "@/lib/openai-costs-credentials";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control":"no-store" };
export async function GET() {
  try { const denied = await requireOwnerSecurityAccess(); if (denied) return denied;
    if (!await getCurrentAdminStaff()) return Response.json({ success:false },{ status:401,headers });
    return Response.json({ success:true, ...(await getCostsCredentialState()) },{ headers });
  } catch { return Response.json({ success:false },{ status:503,headers }); }
}
export async function PUT(request:Request) {
  try { const denied = await requireOwnerSecurityAccess(); if (denied) return denied;
    const actor = await getCurrentAdminStaff(); if (!actor) return Response.json({ success:false },{ status:401,headers });
    const protocol = new URL(request.headers.get("origin") ?? "").protocol;
    if (!isSameOriginRequest(request) || !((protocol === "https:" && hasVerifiedExternalHttpsIngress(request.headers)) || (protocol === "http:" && hasVerifiedLocalDevelopmentIngress(request.headers)))) return Response.json({ success:false },{ status:403,headers });
    const body = await request.json();
    await saveCostsCredential(body,actor.staffId);
    return Response.json({ success:true, ...(await getCostsCredentialState()) },{ headers });
  } catch (error) { return Response.json({ success:false, message:"비용 조회 인증정보를 저장하지 못했습니다." },{ status:error instanceof Error && error.message === "CONFIG_CONFLICT" ? 409 : 400,headers }); }
}
