import { getCurrentAdminStaff, requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { validStoredAiSettings } from "@/lib/ai-settings-model";
import { AiSettingsConflict, AiSettingsValidationError, getAiRuntimeSettings, getAiSettings, saveAiSettings } from "@/lib/ai-settings";
import { getOpenAiAdminState, getOpenAiModelCatalog } from "@/lib/openai-api-settings";
import { getQrHistoryAiDisplay, getQrOrderAiDisplay } from "@/lib/qr-title-settings";
import { shouldShowQrCustomerAiAssistant, shouldShowQrHomeAiAssistant } from "@/lib/qr-home-ai-visibility";
import { listCurrentDiscoveredModelIds, listManagedModels } from "@/lib/ai-model-management";
import { getAdminAiSettings } from "@/lib/admin-ai-boundary";
import { reasoningEffortsForModel } from "@/lib/ai-reasoning-effort";
import { isOwnerModelTestEnabled } from "@/lib/ai-assistant-call-mock";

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
    const [state, runtime, catalog, managed, discoveredModelIds, adminSettings, apiState, qrOrderDisplay, qrHomeDisplay] = await Promise.all([
      getAiSettings(), getAiRuntimeSettings(), getOpenAiModelCatalog().catch(()=>({configured:false,lastLookup:null})), listManagedModels().catch(()=>null), listCurrentDiscoveredModelIds().catch(()=>[]), getAdminAiSettings(),
      getOpenAiAdminState().catch(()=>null), getQrOrderAiDisplay().catch(()=>null), getQrHistoryAiDisplay().catch(()=>null)]);
    const modelOptions = (managed?.models??[]).map(model => {
      const price = model.prices.find(item => item.priceVersion === model.currentPriceVersion) ?? null;
      return { id:model.modelId, name:model.displayName, inputUsd:price?.inputUsd ?? null, cachedInputUsd:price?.cachedInputUsd ?? null,
        cacheStatus:price?.cacheStatus ?? null, outputUsd:price?.outputUsd ?? null, verifiedAt:price?.verifiedAt?.toISOString().slice(0,10) ?? null, approvedAt:price?.approvedAt?.toISOString() ?? null,
        priceVersion:price?.priceVersion ?? null, priceApproved:model.priceApprovalStatus === "APPROVED", priceRecordApproved:Boolean(price && price.approvalStatus === "APPROVED" && !price.effectiveUntil && price.effectiveFrom.getTime() <= Date.now()), priceApprovalStatus:model.priceApprovalStatus, accessStatus:model.accessStatus,
        conditions:price?.conditionsText ?? null, source:price?.sourceUrl ?? null, reasoningEfforts:reasoningEffortsForModel(model.modelId), orderSelectable:model.orderSelectionEligible,
        orderPermissionEnabled:Boolean(model.orderEnabled), orderCallEligible:model.orderPolicyEligible,
        translationSelectable:model.translationSelectionEligible, translationPermissionEnabled:Boolean(model.translationEnabled), translationCallEligible:model.translationPolicyEligible,
        orderReasons:model.orderSelectionReasons, orderCallReasons:model.orderPolicyReasons, translationReasons:model.translationSelectionReasons, translationCallReasons:model.translationPolicyReasons };
    });
    const testReady = runtime.customerPaidTestEnabled && runtime.apiReady && runtime.settings.orderEnabled;
    const qrHomeVisible = qrHomeDisplay === null ? null : Boolean(testReady && runtime.settings.tableEnabled || shouldShowQrHomeAiAssistant(qrHomeDisplay && runtime.apiReady && runtime.settings.orderEnabled && runtime.settings.tableEnabled, runtime.orderAvailable));
    const qrOrderVisible = qrOrderDisplay === null ? null : Boolean(testReady && runtime.settings.tableEnabled && runtime.settings.orderModel || runtime.apiReady && shouldShowQrCustomerAiAssistant(qrOrderDisplay, runtime.settings.orderEnabled, runtime.settings.tableEnabled, runtime.orderAvailable));
    const customerStatus = { apiEnabled:apiState?.enabled ?? null, keyConfigured:apiState?.configured ?? null, masterKeyReady:apiState?.masterKeyConfigured ?? null,
      apiReady:runtime.apiReady, productionEnvironment:runtime.productionEnvironment, testEnabled:runtime.customerPaidTestEnabled,
      runtimeError:runtime.runtimeError || !managed, policyReasons:runtime.policyReasons, orderAvailable:runtime.orderAvailable,
      qrHomeDisplay, qrOrderDisplay, qrHomeVisible, qrOrderVisible };
    return Response.json({ success: true, ...state, adminSettings, apiReady: runtime.apiReady, modelCatalog: catalog, modelOptions, discoveredModelIds, customerStatus,
      orderAvailable:runtime.orderAvailable, translationAvailable:runtime.translationAvailable, budgetEnforcementReady:runtime.budgetEnforcementReady,
      customerPaidTestEnabled:runtime.customerPaidTestEnabled,
      paidModelTestEnabled:isOwnerModelTestEnabled() }, { headers });
  } catch { return Response.json({ success: false, message: "AI 설정을 불러오지 못했습니다." }, { status: 503, headers }); }
}
export async function PUT(request: Request) {
  try {
    const auth = await authorize(); if (auth.denied) return auth.denied;
    if (!secureWrite(request)) return Response.json({ success: false, message: "안전한 동일 출처 연결이 필요합니다." }, { status: 403, headers });
    const body = await request.json().catch(() => null) as { settings?: unknown; revision?: unknown; confirmOrderModel?: unknown; confirmTranslationModel?: unknown; adminOptions?: { descriptionEnabled: boolean; translationEnabled: boolean; descriptionModel?: string | null; translationModel?: string | null } } | null;
    if (!body || !validStoredAiSettings(body.settings) || !Number.isSafeInteger(body.revision) || Number(body.revision) < 0 ||
        (body.confirmOrderModel !== undefined && typeof body.confirmOrderModel !== "boolean") ||
        (body.confirmTranslationModel !== undefined && typeof body.confirmTranslationModel !== "boolean")) {
      return Response.json({ success: false, message: "AI 설정값을 확인해 주세요." }, { status: 400, headers });
    }
    await saveAiSettings(body.settings, Number(body.revision), auth.actor.staffId, body.adminOptions, body.confirmOrderModel === true, body.confirmTranslationModel === true);
    return Response.json({ success: true, ...(await getAiSettings()), adminSettings: await getAdminAiSettings() }, { headers });
  } catch (error) { return Response.json({ success: false, message: error instanceof AiSettingsConflict || error instanceof AiSettingsValidationError ? error.message : "AI 설정을 저장하지 못했습니다." }, { status: error instanceof AiSettingsConflict ? 409 : error instanceof AiSettingsValidationError ? 400 : 503, headers }); }
}
