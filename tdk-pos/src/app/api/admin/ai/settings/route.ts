import { getCurrentAdminStaff, requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { validStoredAiSettings } from "@/lib/ai-settings-model";
import { AiSettingsConflict, AiSettingsValidationError, getAiRuntimeSettings, getAiSettings, saveAiSettings } from "@/lib/ai-settings";
import { getOpenAiModelCatalog } from "@/lib/openai-api-settings";
import { listManagedModels } from "@/lib/ai-model-management";
import { getAdminAiSettings } from "@/lib/admin-ai-boundary";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
async function authorize() {
  const denied = await requireOwnerSecurityAccess();
  if (denied) return { denied };
  const actor = await getCurrentAdminStaff();
  return actor ? { actor } : { denied: Response.json({ success: false }, { status: 401, headers }) };
}
function secureWrite(request: Request) {
  if (!isSameOriginRequest(request)) return false;
  try {
    const protocol = new URL(request.headers.get("origin") ?? "").protocol;
    return (hasVerifiedExternalHttpsIngress(request.headers) && protocol === "https:") ||
      (hasVerifiedLocalDevelopmentIngress(request.headers) && protocol === "http:");
  } catch { return false; }
}
export async function GET() {
  try {
    const auth = await authorize(); if (auth.denied) return auth.denied;
    const [state, runtime, catalog, managed, adminSettings] = await Promise.all([getAiSettings(), getAiRuntimeSettings(), getOpenAiModelCatalog(), listManagedModels(), getAdminAiSettings()]);
    const modelOptions = managed.models.map(model => {
      const price = model.prices.find(item => item.priceVersion === model.currentPriceVersion) ?? null;
      return { id:model.modelId, name:model.displayName, inputUsd:price?.inputUsd ?? null, cachedInputUsd:price?.cachedInputUsd ?? null,
        cacheStatus:price?.cacheStatus ?? null, outputUsd:price?.outputUsd ?? null, verifiedAt:price?.verifiedAt?.toISOString().slice(0,10) ?? null,
        conditions:price?.conditionsText ?? null, source:price?.sourceUrl ?? null, orderSelectable:model.orderPolicyEligible,
        translationSelectable:model.translationPolicyEligible, orderReasons:model.orderPolicyReasons, translationReasons:model.translationPolicyReasons };
    });
    return Response.json({ success: true, ...state, adminSettings, apiReady: runtime.apiReady, modelCatalog: catalog, modelOptions,
      budgetEnforcementReady: false }, { headers });
  } catch { return Response.json({ success: false, message: "AI 설정을 불러오지 못했습니다." }, { status: 503, headers }); }
}
export async function PUT(request: Request) {
  try {
    const auth = await authorize(); if (auth.denied) return auth.denied;
    if (!secureWrite(request)) return Response.json({ success: false, message: "안전한 동일 출처 연결이 필요합니다." }, { status: 403, headers });
    const body = await request.json().catch(() => null) as { settings?: unknown; revision?: unknown; adminOptions?: { descriptionEnabled: boolean; translationEnabled: boolean; descriptionModel?: string | null; translationModel?: string | null } } | null;
    if (!body || !validStoredAiSettings(body.settings) || !Number.isSafeInteger(body.revision) || Number(body.revision) < 0) {
      return Response.json({ success: false, message: "AI 설정값을 확인해 주세요." }, { status: 400, headers });
    }
    await saveAiSettings(body.settings, Number(body.revision), auth.actor.staffId, body.adminOptions);
    return Response.json({ success: true, ...(await getAiSettings()), adminSettings: await getAdminAiSettings() }, { headers });
  } catch (error) { return Response.json({ success: false, message: error instanceof AiSettingsConflict || error instanceof AiSettingsValidationError ? error.message : "AI 설정을 저장하지 못했습니다." }, { status: error instanceof AiSettingsConflict ? 409 : error instanceof AiSettingsValidationError ? 400 : 503, headers }); }
}
