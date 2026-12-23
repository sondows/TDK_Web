import { executeCustomerAssistant } from "@/lib/ai-assistant-call-mock";
import { isQrCustomerLanguage } from "@/lib/qr-customer-language";
import { isSameOriginQrRequest } from "@/lib/qr-visit-session";

const headers = { "Cache-Control": "no-store" };
const maxBodyBytes = 65_536;
const failure = (code: string, status: number) => Response.json({ success: false, code }, { status, headers });

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !isSameOriginQrRequest(request) ||
      (process.env.NODE_ENV === "production" && new URL(origin).protocol !== "https:")) {
    return failure("ORIGIN_UNTRUSTED", 403);
  }
  if (Number(request.headers.get("content-length")) > maxBodyBytes) return failure("QUESTION_TOO_LONG", 413);
  const reader = request.body?.getReader();
  if (!reader) return failure("INVALID_AI_INPUT", 400);
  const decoder = new TextDecoder();
  let bytes = 0;
  let raw = "";
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      bytes += chunk.value.byteLength;
      if (bytes > maxBodyBytes) {
        await reader.cancel().catch(() => undefined);
        return failure("QUESTION_TOO_LONG", 413);
      }
      raw += decoder.decode(chunk.value, { stream: true });
    }
    raw += decoder.decode();
  } catch { return failure("INVALID_AI_INPUT", 400); }
  finally { reader.releaseLock(); }
  let body: { question?: unknown; language?: unknown; conversationId?: unknown; idempotencyKey?: unknown } | null;
  try { body = JSON.parse(raw); } catch { return failure("INVALID_AI_INPUT", 400); }
  if (!body || typeof body.question !== "string" || !body.question.trim() || !isQrCustomerLanguage(body.language) ||
      typeof body.conversationId !== "string" || !/^[A-Za-z0-9_-]{16,80}$/.test(body.conversationId) ||
      typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,80}$/.test(body.idempotencyKey)) {
    return failure("INVALID_AI_INPUT", 400);
  }
  const { question, language, conversationId, idempotencyKey } = body;
  try {
    const result = await executeCustomerAssistant(request, { question, language, conversationId, idempotencyKey });
    if (result.state === "SUCCEEDED" && result.answer) return Response.json({ success: true, answer: result.answer }, { headers });
    if(result.response?.error==="QUOTA_EXCEEDED")return failure("AI_BILLING_UNAVAILABLE",503);
    return result.state === "DISPATCHING" || result.state === "UNKNOWN"
      ? failure("AI_REPLY_UNCONFIRMED", 409)
      : failure("AI_REPLY_FAILED", 502);
  } catch (error) {
    switch (error instanceof Error ? error.message : "") {
      case "AI_AUTH_REQUIRED":
        return failure("AI_AUTH_REQUIRED", 401);
      case "ACCESS_QUESTION_LIMIT":
        return failure("ACCESS_QUESTION_LIMIT", 429);
      case "DAILY_BUDGET_LIMIT":
      case "MONTHLY_BUDGET_LIMIT":
        return failure("AI_COST_LIMIT_REACHED",429);
      case "COST_UNCONFIRMED":
        return failure("AI_COST_LIMIT_UNAVAILABLE",503);
      case "QUESTION_TOO_LONG":
        return failure("QUESTION_TOO_LONG", 400);
      case "REQUEST_CONFLICT":
        return failure("AI_REPLY_UNCONFIRMED", 409);
      case "AI_PURPOSE_DISABLED":
      case "AI_MODEL_MISSING":
      case "AI_MODEL_INELIGIBLE":
      case "API_ACCESS_UNCONFIRMED":
        return failure("AI_UNAVAILABLE", 503);
      default:
        return failure("AI_REPLY_FAILED", 503);
    }
  }
}
