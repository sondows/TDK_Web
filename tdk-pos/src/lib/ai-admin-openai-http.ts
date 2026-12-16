import "server-only";
import { executeAdminMock } from "@/lib/ai-execution";
import type { AdminAiCallPurpose } from "@/lib/ai-call-purpose";
import type { CountRequest } from "@/lib/ai-admin-token-preflight";

type Transport = (path: "/v1/responses/input_tokens" | "/v1/responses", body: unknown) => Promise<Response>;
const number = (value: unknown): number | null => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
const obj = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Network implementation is intentionally unreachable until the production boundary is approved. */
function productionTransportReady(): boolean { return false; }
export async function blockedAdminOpenAiPost(key: string, path: "/v1/responses/input_tokens" | "/v1/responses", body: unknown): Promise<unknown> {
  // This unconditional guard is not configurable by environment variables or callers.
  if (!productionTransportReady()) throw new Error("ADMIN_PAID_TRANSPORT_NOT_READY");
  const response = await fetch(`https://api.openai.com${path}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error("OPENAI_HTTP_ERROR");
  return response.json();
}

/** Extract only verifiable accounting evidence; absence is never interpreted as zero. */
export function parseAdminOpenAiResponse(body: unknown) {
  const r = obj(body), u = obj(r.usage), details = obj(u.input_tokens_details), outputDetails = obj(u.output_tokens_details);
  if (typeof r.id !== "string" || typeof r.model !== "string") throw new Error("OPENAI_RESPONSE_UNVERIFIED");
  const inputTokens = number(u.input_tokens), cachedInputTokens = number(details.cached_tokens), outputTokens = number(u.output_tokens);
  const totalTokens = number(u.total_tokens), reasoningTokens = number(outputDetails.reasoning_tokens);
  // An absent or inconsistent TTL breakdown remains unverified.
  const write = number(details.cache_write_tokens);
  const split = details.cache_write_tokens_details;
  let write30: number | null = null, write12: number | null = null;
  if (split !== undefined) {
    const d = obj(split); write30 = number(d.ttl_30m_tokens); write12 = number(d.ttl_12h_tokens);
    if (write30 === null || write12 === null || write === null || write30 + write12 !== write) { write30 = null; write12 = null; }
  }
  const usage = inputTokens === null || cachedInputTokens === null || outputTokens === null ? null : {
    inputTokens, cachedInputTokens, outputTokens, reasoningTokens, totalTokens,
    ...(write30 !== null && write12 !== null ? { cacheWrite30mTokens: write30, cacheWrite12hTokens: write12 } : {}),
  };
  const text: string[] = [];
  if (Array.isArray(r.output)) for (const item of r.output) {
    const message = obj(item);
    if (message.type === "message" && Array.isArray(message.content)) for (const part of message.content) {
      const content = obj(part); if (content.type === "output_text" && typeof content.text === "string") text.push(content.text);
    }
  }
  const completionStatus = r.status === "completed" && text.length ? "completed" as const : r.status === "incomplete" ? "incomplete" as const : undefined;
  return { responseId: r.id, responseModel: r.model, usage, completionStatus, generatedResult: completionStatus === "completed" ? text.join("") : null };
}

/** Exercises official-shaped HTTP traffic and the existing DB flow without external network. */
export async function executeAdminHttpMock(input: { purpose: AdminAiCallPurpose; idempotencyKey: string; payload: CountRequest }, transport: Transport) {
  if (process.env.NODE_ENV !== "test") throw new Error("MOCK_EXECUTION_DISABLED");
  const post = async (path: Parameters<Transport>[0], request: unknown) => {
    const response = await transport(path, request);
    if (!response.ok) throw new Error("OPENAI_HTTP_ERROR");
    const text = await response.text();
    if (text.length > 2_000_000) throw new Error("OPENAI_RESPONSE_TOO_LARGE");
    return JSON.parse(text) as unknown;
  };
  return executeAdminMock(input, async ({ modelId, payload, maxOutputTokens }) => {
    const request = obj(payload);
    if (request.model !== modelId || request.max_output_tokens !== maxOutputTokens || maxOutputTokens !== 2048) throw new Error("REQUEST_LIMIT_OR_MODEL_MISMATCH");
    return parseAdminOpenAiResponse(await post("/v1/responses", request));
  }, async request => post("/v1/responses/input_tokens", request));
}
