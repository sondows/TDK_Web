import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { KnowledgeConflict, KnowledgeNotFound, KnowledgeValidationError, listKnowledgeForAdmin, saveKnowledge } from "@/lib/ai-knowledge";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
function secureWrite(request: Request) {
  if (!isSameOriginRequest(request)) return false;
  try {
    const protocol = new URL(request.headers.get("origin") ?? "").protocol;
    return (hasVerifiedExternalHttpsIngress(request.headers) && protocol === "https:") ||
      (hasVerifiedLocalDevelopmentIngress(request.headers) && protocol === "http:");
  } catch { return false; }
}
async function actor() {
  const staff = await getCurrentAdminStaff();
  return staff ? { staff } : { denied: Response.json({ success: false }, { status: 401, headers }) };
}
function failure(error: unknown) {
  const status = error instanceof KnowledgeConflict ? 409 : error instanceof KnowledgeNotFound ? 404 : error instanceof KnowledgeValidationError ? 400 : 503;
  return Response.json({ success: false, message: status === 503 ? "안내 정보를 안전하게 처리하지 못했습니다." : (error as Error).message }, { status, headers });
}
export async function GET() {
  try { const auth = await actor(); if (auth.denied) return auth.denied;
    return Response.json({ success: true, ...(await listKnowledgeForAdmin()) }, { headers });
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    const auth = await actor(); if (auth.denied) return auth.denied;
    if (!secureWrite(request)) return Response.json({ success: false, message: "안전한 동일 출처 연결이 필요합니다." }, { status: 403, headers });
    const body = await request.json().catch(() => null) as { entry?: unknown; entryId?: unknown; revision?: unknown; localizationSources?: unknown } | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new KnowledgeValidationError("입력값을 확인해 주세요.");
    const result = await saveKnowledge(body.entry, body.entryId, body.revision, auth.staff.staffId, body.localizationSources);
    return Response.json({ success: true, ...result }, { headers });
  } catch (error) { return failure(error); }
}
