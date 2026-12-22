import { requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { OpenAiProbeBusy, runOwnerOpenAiConnectionTest } from "@/lib/openai-connection-test";
import { OpenAiSettingsError } from "@/lib/openai-api-settings";
import { ApiMasterKeyError } from "@/lib/api-master-key";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function POST(request: Request) {
  try {
    const denied = await requireOwnerSecurityAccess(); if (denied) return denied;
    let secure = false;
    try { secure = isSameOriginRequest(request) && hasVerifiedExternalHttpsIngress(request.headers) && new URL(request.headers.get("origin") ?? "").protocol === "https:"; } catch { /* deny */ }
    if (!secure) return Response.json({ success: false, message: "안전한 동일 출처 연결이 필요합니다." }, { status: 403, headers });
    const result = await runOwnerOpenAiConnectionTest();
    return Response.json({ success: true, status: result.status }, { headers });
  } catch (error) {
    const credentials = error instanceof OpenAiSettingsError || error instanceof ApiMasterKeyError;
    return Response.json({ success: false, message: error instanceof OpenAiProbeBusy || credentials ? error.message : "연결 테스트를 처리하지 못했습니다." },
      { status: error instanceof OpenAiProbeBusy ? 409 : credentials ? 400 : 503, headers });
  }
}
