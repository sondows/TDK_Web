import { requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { OpenAiProbeBusy, runOwnerOpenAiSelectedModelTest } from "@/lib/openai-connection-test";
import { OpenAiSettingsError } from "@/lib/openai-api-settings";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control":"no-store" };
export async function POST(request:Request) {
  try {
    const denied=await requireOwnerSecurityAccess(); if (denied) return denied;
    let secure=false;
    try { const protocol=new URL(request.headers.get("origin")??"").protocol;
      secure=isSameOriginRequest(request)&&hasVerifiedExternalHttpsIngress(request.headers)&&protocol==="https:";
    } catch { /* deny */ }
    if (!secure) return Response.json({success:false,message:"안전한 동일 출처 연결이 필요합니다."},{status:403,headers});
    const body = await request.json().catch(() => null) as { question?: unknown; idempotencyKey?: unknown } | null;
    if (!body || typeof body.question !== "string" || typeof body.idempotencyKey !== "string") {
      return Response.json({success:false,message:"질문과 요청 식별자를 확인해 주세요."},{status:400,headers});
    }
    const result = await runOwnerOpenAiSelectedModelTest(request, body.question, body.idempotencyKey);
    const response = result.response;
    const usage = response?.usage;
    return Response.json({
      success: result.state === "SUCCEEDED", state: result.state, duplicate: result.duplicate,
      question: body.question, answer: result.answer, modelId: result.modelId, reasoningEffort: result.reasoningEffort,
      responseModel: response?.responseModel ?? null, durationMs: response?.durationMs ?? null,
      priceVersion: result.priceVersion, responseStatus: response?.responseStatus ?? null, error: response?.error ?? null,
      usage: usage ? {input:usage.inputTokens,cachedInput:usage.cachedInputTokens,output:usage.outputTokens,reasoning:usage.reasoningTokens} : null,
      message: result.duplicate ? "이미 처리된 요청입니다. 자동으로 다시 호출하지 않습니다."
        : response?.error === "OUTPUT_LIMIT_REACHED" ? "최대 출력 토큰에 도달해 답변이 완료되지 않았습니다."
        : result.state === "SUCCEEDED" ? null : `모델 호출 결과: ${response?.error ?? result.state}`,
    },{headers});
  } catch(error) {
    return Response.json({success:false,message:error instanceof OpenAiProbeBusy||error instanceof OpenAiSettingsError?error.message:"실제 모델 테스트를 처리하지 못했습니다."},
      {status:error instanceof OpenAiProbeBusy?409:error instanceof OpenAiSettingsError?400:503,headers});
  }
}
