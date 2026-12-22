import { getCurrentAdminStaff, requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { deleteOpenAiSettings, getOpenAiAdminState, OpenAiSettingsConflict, OpenAiSettingsError, saveOpenAiSettings } from "@/lib/openai-api-settings";
import { normalizeOpenAiInfo } from "@/lib/openai-management-model";
import { ApiMasterKeyError } from "@/lib/api-master-key";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

async function authorize() {
  const denied = await requireOwnerSecurityAccess();
  if (denied) return { denied };
  const actor = await getCurrentAdminStaff();
  return actor ? { actor } : { denied: Response.json({ success: false, message: "관리자 인증이 필요합니다." }, { status: 401, headers }) };
}

function secureWrite(request: Request) {
  if (!isSameOriginRequest(request)) return false;
  const https = hasVerifiedExternalHttpsIngress(request.headers);
  try { return https && new URL(request.headers.get("origin") ?? "").protocol === "https:"; }
  catch { return false; }
}

export async function GET() {
  try {
    const auth = await authorize();
    if (auth.denied) return auth.denied;
    return Response.json({ success: true, ...(await getOpenAiAdminState()) }, { headers });
  } catch (error) { return Response.json({ success: false, message: error instanceof ApiMasterKeyError ? error.message : "API 설정을 불러오지 못했습니다." }, { status: 503, headers }); }
}

export async function PUT(request: Request) {
  try {
    const auth = await authorize();
    if (auth.denied) return auth.denied;
    if (!secureWrite(request)) return Response.json({ success: false, message: "안전한 동일 출처 연결이 필요합니다." }, { status: 403, headers });
    const body = await request.json().catch(() => null) as { apiKey?: unknown; enabled?: unknown; revision?: unknown; info?: unknown } | null;
    const info = normalizeOpenAiInfo(body?.info);
    if (!body || typeof body.apiKey !== "string" || typeof body.enabled !== "boolean" || !Number.isSafeInteger(body.revision) || Number(body.revision) < 0 || !info) {
      return Response.json({ success: false, message: "API 설정을 확인해 주세요." }, { status: 400, headers });
    }
    await saveOpenAiSettings({ apiKey: body.apiKey, enabled: body.enabled, revision: Number(body.revision), info }, auth.actor.staffId);
    return Response.json({ success: true, ...(await getOpenAiAdminState()) }, { headers });
  } catch (error) {
    const expected = error instanceof OpenAiSettingsError || error instanceof ApiMasterKeyError;
    return Response.json({ success: false, message: expected ? error.message : "API 설정을 안전하게 저장하지 못했습니다." },
      { status: error instanceof OpenAiSettingsConflict ? 409 : expected ? 400 : 503, headers });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await authorize();
    if (auth.denied) return auth.denied;
    if (!secureWrite(request)) return Response.json({ success: false, message: "안전한 동일 출처 연결이 필요합니다." }, { status: 403, headers });
    const body = await request.json().catch(() => null) as { revision?: unknown } | null;
    if (!body || !Number.isSafeInteger(body.revision) || Number(body.revision) < 0) return Response.json({ success: false, message: "API 설정을 확인해 주세요." }, { status: 400, headers });
    await deleteOpenAiSettings(auth.actor.staffId, Number(body.revision));
    return Response.json({ success: true, ...(await getOpenAiAdminState()) }, { headers });
  } catch (error) { return Response.json({ success: false, message: error instanceof OpenAiSettingsConflict || error instanceof ApiMasterKeyError ? error.message : "API 설정을 삭제하지 못했습니다." }, { status: error instanceof OpenAiSettingsConflict ? 409 : error instanceof ApiMasterKeyError ? 400 : 503, headers }); }
}
