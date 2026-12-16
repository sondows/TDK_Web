import { getCurrentAdminStaff, requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { approveManualManagedPrice, listCurrentDiscoveredModelIds, listManagedModels, ModelConflict, ModelInputError, ModelNotFound, registerManagedModel, updateManagedModel } from "@/lib/ai-model-management";
import { saveManagedPriceCaps, SafetyPolicyConflict, SafetyPolicyValidationError } from "@/lib/ai-model-safety-policy";
import { approveBatchPrice, createBatchPriceDraft, getBatchPriceStatus } from "@/lib/ai-batch-price-management";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
async function authorize() {
  const denied = await requireOwnerSecurityAccess();
  if (denied) return { denied };
  const actor = await getCurrentAdminStaff();
  return actor ? { actor } : { denied: Response.json({ success:false }, { status:401, headers }) };
}
function secureWrite(request: Request) {
  if (!isSameOriginRequest(request)) return false;
  try {
    const protocol = new URL(request.headers.get("origin") ?? "").protocol;
    return (hasVerifiedExternalHttpsIngress(request.headers) && protocol === "https:") ||
      (hasVerifiedLocalDevelopmentIngress(request.headers) && protocol === "http:");
  } catch { return false; }
}
function errorResponse(error: unknown) {
  const status = error instanceof ModelConflict || error instanceof SafetyPolicyConflict ? 409
    : error instanceof ModelInputError || error instanceof SafetyPolicyValidationError ? 400 : error instanceof ModelNotFound ? 404 : 503;
  return Response.json({ success:false, message:status === 503 ? "모델 관리 요청을 처리하지 못했습니다." : (error as Error).message }, { status, headers });
}
export async function GET(request: Request) {
  try {
    const auth = await authorize(); if (auth.denied) return auth.denied;
    const url = new URL(request.url), id = url.searchParams.get("modelId");
    const tariff = url.searchParams.get("tariffType");
    if (tariff !== null) {
      if (!id || (tariff !== "STANDARD" && tariff !== "BATCH")) throw new ModelInputError("요금 유형과 모델을 확인해 주세요.");
      if (tariff === "BATCH") return Response.json({ success: true, ...await getBatchPriceStatus(id) }, { headers });
      return Response.json({ success: true, tariffType: "STANDARD", ...await listManagedModels(id) }, { headers });
    }
    const [managed, discoveredModelIds] = await Promise.all([listManagedModels(id ?? undefined), listCurrentDiscoveredModelIds()]);
    return Response.json({ success:true, ...managed, discoveredModelIds }, { headers });
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request) {
  try {
    const auth = await authorize(); if (auth.denied) return auth.denied;
    if (!secureWrite(request)) return Response.json({ success:false, message:"안전한 동일 출처 연결이 필요합니다." }, { status:403, headers });
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new ModelInputError("요청을 확인해 주세요.");
    let responseData: Record<string,unknown> = {};
    switch (body.action) {
      case "register": await registerManagedModel(body,auth.actor.staffId); break;
      case "update": await updateManagedModel(body,auth.actor.staffId); break;
      case "approvePrice":
        if (body.tariffType !== undefined && body.tariffType !== "STANDARD") throw new ModelInputError("Standard 가격의 요금 유형을 확인해 주세요.");
        responseData = await approveManualManagedPrice(body,auth.actor.staffId); break;
      case "createBatchPriceDraft": responseData = await createBatchPriceDraft(body,auth.actor.staffId); break;
      case "approveBatchPrice": responseData = await approveBatchPrice(body,auth.actor.staffId); break;
      case "safetyCaps": await saveManagedPriceCaps({ revision:body.revision, maxInputUsd:body.maxInputUsd,
        maxCachedInputUsd:body.maxCachedInputUsd, maxOutputUsd:body.maxOutputUsd }, auth.actor.staffId); break;
      default: throw new ModelInputError("요청을 확인해 주세요.");
    }
    return Response.json({ success:true, ...responseData }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
