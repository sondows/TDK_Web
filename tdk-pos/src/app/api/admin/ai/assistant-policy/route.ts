import { getCurrentAdminStaff, requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { getAssistantPolicyForSettings, saveAssistantPolicy } from "@/lib/ai-assistant-policy";
import { DEFAULT_ASSISTANT_POLICY, validAssistantPolicy } from "@/lib/ai-assistant-policy-model";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function GET() {
  try {
    const denied = await requireOwnerSecurityAccess(); if (denied) return denied;
    if (!await getCurrentAdminStaff()) return Response.json({ success: false }, { status: 401, headers });
    return Response.json({ success: true, ...await getAssistantPolicyForSettings(), enforcement: "NOT_ENFORCED" }, { headers });
  } catch { return Response.json({ success: false }, { status: 503, headers }); }
}
export async function PUT(request: Request) {
  try {
    const denied = await requireOwnerSecurityAccess(); if (denied) return denied;
    const actor = await getCurrentAdminStaff(); if (!actor) return Response.json({ success: false }, { status: 401, headers });
    let secure = false;
    try { const protocol = new URL(request.headers.get("origin") ?? "").protocol;
      secure = isSameOriginRequest(request) && ((protocol === "https:" && hasVerifiedExternalHttpsIngress(request.headers)) || (protocol === "http:" && hasVerifiedLocalDevelopmentIngress(request.headers)));
    } catch { /* Invalid origin. */ }
    if (!secure) return Response.json({ success: false }, { status: 403, headers });
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ success: false }, { status: 400, headers });
    const data = body as Record<string, unknown>;
    if (Object.keys(data).some(key => !["confirmRestore","policy","restoreDefaults","preserveOutputLimit"].includes(key)) ||
        typeof data.restoreDefaults !== "boolean" || typeof data.confirmRestore !== "boolean" ||
        (data.preserveOutputLimit !== undefined && typeof data.preserveOutputLimit !== "boolean") ||
        !validAssistantPolicy(data.policy) || data.restoreDefaults && !data.confirmRestore) return Response.json({ success: false }, { status: 400, headers });
    const policy = data.restoreDefaults ? { ...data.policy, customerRole: DEFAULT_ASSISTANT_POLICY.customerRole, staffRole: DEFAULT_ASSISTANT_POLICY.staffRole } : data.policy;
    await saveAssistantPolicy(policy, actor.staffId, data.preserveOutputLimit === true);
    return Response.json({ success: true, ...await getAssistantPolicyForSettings(), enforcement: "NOT_ENFORCED" }, { headers });
  } catch (error) { return Response.json({ success: false }, { status: error instanceof Error && error.message === "AI_POLICY_CONFLICT" ? 409 : 503, headers }); }
}
