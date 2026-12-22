import "server-only";
import { getEnabledOpenAiApiKey, getEnabledOpenAiModelContext, getOpenAiAdminState, OpenAiSettingsError } from "@/lib/openai-api-settings";
import { getAiRuntimeSettings, getAiSettingsForCallInTransaction } from "@/lib/ai-settings";
import { db } from "@/db";
import { getManagedCallPolicyInTransaction } from "@/lib/ai-model-management";
import type { AssistantProviderResult } from "@/lib/ai-access-counted-mock";
import { MAX_ASSISTANT_RESPONSE_CHARS, type buildAssistantResponsesRequest } from "@/lib/ai-public-request-model";

export type OpenAiErrorCode = "KEY_MISSING" | "API_DISABLED" | "SERVICE_DISABLED" | "MASTER_KEY_ERROR" | "DECRYPTION_ERROR" | "AUTH_FAILED" | "FORBIDDEN" | "MODEL_UNAVAILABLE" | "RATE_LIMIT" | "QUOTA_EXCEEDED" | "SERVER_ERROR" | "NETWORK_ERROR" | "TIMEOUT" | "CANCELLED" | "INVALID_RESPONSE" | "UNKNOWN";
export class OpenAiFailure extends Error {
  constructor(public readonly code: OpenAiErrorCode, public readonly requestId: string | null = null) { super("OpenAI 요청을 처리하지 못했습니다."); }
}
export type OpenAiUsage = { input: number | null; cachedInput: number | null; output: number | null; reasoning: number | null; total: number | null };
export type OpenAiPriceSnapshot = { modelRevision: number; priceVersion: number; inputUsd: string; cachedInputUsd: string | null;
  cacheStatus: "PRICED" | "UNSUPPORTED"; outputUsd: string; serviceTier: string; conditions: string; checkedAt: string };
export type OpenAiCallRecord = { purpose: "ORDER" | "TRANSLATION"; requestedModel: string; responseModel: string | null;
  startedAt: string; endedAt: string; durationMs: number; requestId: string | null; responseId: string | null;
  usage: OpenAiUsage | null; success: boolean; error: OpenAiErrorCode | null; priceSnapshot: OpenAiPriceSnapshot | null };

function classify(status: number, body: unknown): OpenAiErrorCode {
  const error = (body as { error?: { code?: unknown; type?: unknown } } | null)?.error;
  const code = typeof error?.code === "string" ? error.code : "";
  const type = typeof error?.type === "string" ? error.type : "";
  if (status === 401) return "AUTH_FAILED";
  if (status === 403) return "FORBIDDEN";
  if (["model_not_found", "model_not_supported"].includes(code) || status === 404) return "MODEL_UNAVAILABLE";
  if (status === 429 && ["insufficient_quota", "credit_balance_exhausted", "organization_spend_limit_exceeded", "project_spend_limit_exceeded"].includes(code)) return "QUOTA_EXCEEDED";
  if (status === 429 && (type === "insufficient_quota" || type === "billing_error")) return "QUOTA_EXCEEDED";
  if (status === 429) return "RATE_LIMIT";
  if (status >= 500) return "SERVER_ERROR";
  return "UNKNOWN";
}

function safeId(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_.:-]{1,160}$/.test(value) ? value : null;
}
function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function readOpenAiResponse(body: unknown) {
  const result = body as { id?: unknown; model?: unknown; status?: unknown; output?: Array<{ type?: unknown; content?: Array<{ type?: unknown; text?: unknown }> }>;
    incomplete_details?: { reason?: unknown };
    usage?: { input_tokens?: unknown; output_tokens?: unknown; total_tokens?: unknown; input_tokens_details?: { cached_tokens?: unknown }; output_tokens_details?: { reasoning_tokens?: unknown } } } | null;
  if (!result || !Array.isArray(result.output) || !safeId(result.id) || !safeId(result.model)) throw new OpenAiFailure("INVALID_RESPONSE");
  const pieces: string[] = [];
  for (const item of result.output) if (item && item.type === "message" && Array.isArray(item.content)) {
    for (const part of item.content) if (part && part.type === "output_text" && typeof part.text === "string") pieces.push(part.text);
  }
  const u = result.usage;
  const usage: OpenAiUsage | null = u ? { input: count(u.input_tokens), cachedInput: count(u.input_tokens_details?.cached_tokens),
    output: count(u.output_tokens), reasoning: count(u.output_tokens_details?.reasoning_tokens), total: count(u.total_tokens) } : null;
  return { text: pieces.join(""), responseId: safeId(result.id)!, responseModel: safeId(result.model)!, usage,
    status: result.status, incompleteReason: result.incomplete_details?.reason };
}

export function parseOpenAiTextResponse(body: unknown) {
  const { text, responseId, responseModel, usage, status } = readOpenAiResponse(body);
  if (status !== "completed" || !text) throw new OpenAiFailure("INVALID_RESPONSE");
  return { text, responseId, responseModel, usage };
}

async function request(key: string, path: "models" | "responses", payload: unknown, timeoutMs: number, signal?: AbortSignal) {
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  if (signal?.aborted) throw new OpenAiFailure("CANCELLED");
  signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const response = await fetch(`https://api.openai.com/v1/${path}`, { method: path === "models" ? "GET" : "POST",
      headers: { Authorization: `Bearer ${key}`, ...(path === "responses" ? { "Content-Type": "application/json" } : {}) },
      ...(path === "responses" ? { body: JSON.stringify(payload) } : {}), redirect: "error", cache: "no-store", signal: controller.signal });
    const text = await response.text();
    if (text.length > MAX_ASSISTANT_RESPONSE_CHARS) throw new OpenAiFailure("INVALID_RESPONSE");
    let body: unknown;
    try { body = JSON.parse(text); } catch { if (!response.ok) throw new OpenAiFailure(classify(response.status, null), safeId(response.headers.get("x-request-id"))); throw new OpenAiFailure("INVALID_RESPONSE"); }
    if (!response.ok) throw new OpenAiFailure(classify(response.status, body), safeId(response.headers.get("x-request-id")));
    return { body, requestId: safeId(response.headers.get("x-request-id")) };
  } catch (error) {
    if (error instanceof OpenAiFailure) throw error;
    if (timedOut) throw new OpenAiFailure("TIMEOUT");
    if (signal?.aborted) throw new OpenAiFailure("CANCELLED");
    throw new OpenAiFailure("NETWORK_ERROR");
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", cancel); }
}

/** Only the OWNER-checked connection service should call this key-specific helper. */
export async function requestModelsForOwnerProbe(key: string, signal?: AbortSignal) {
  const { body, requestId } = await request(key, "models", null, 10000, signal);
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data) || data.some(row => !safeId((row as { id?: unknown })?.id))) throw new OpenAiFailure("INVALID_RESPONSE");
  return { models: data.map(row => {
    const id = String(row.id);
    // These are non-authoritative family hints, not capability or entitlement proof.
    const categoryHint = /^text-embedding-/i.test(id) ? "EMBEDDING" : /^(?:dall-e|gpt-image)-/i.test(id) ? "IMAGE"
      : /^(?:whisper|tts)-/i.test(id) ? "AUDIO" : /^(?:sora)-/i.test(id) ? "VIDEO" : "UNKNOWN";
    return { id, categoryHint, textSupport: "UNKNOWN" as const };
  }), requestId };
}

/** The pre-ledger owner probe is retired. Model tests use the common assistant flow. */
export async function requestOpenAiModelTest(): Promise<never> {
  throw new OpenAiFailure("SERVICE_DISABLED");
}

/** Sends the authorized payload once. A transport failure may have incurred usage. */
export async function requestAssistantResponses(key: string, payload: ReturnType<typeof buildAssistantResponsesRequest>,
  timeoutMs: number): Promise<AssistantProviderResult> {
  const started = Date.now();
  try {
    const response = await request(key, "responses", payload, timeoutMs);
    const parsed = readOpenAiResponse(response.body);
    const u = parsed.usage;
    const usage = u && u.input !== null && u.cachedInput !== null && u.output !== null
      ? { inputTokens: u.input, cachedInputTokens: u.cachedInput, outputTokens: u.output, reasoningTokens: u.reasoning } : null;
    const success = parsed.status === "completed" && Boolean(parsed.text.trim());
    const incomplete = parsed.status === "incomplete";
    const error = success ? null : incomplete
      ? parsed.incompleteReason === "max_output_tokens" ? "OUTPUT_LIMIT_REACHED" : "INCOMPLETE_RESPONSE"
      : parsed.status === "failed" ? "RESPONSE_FAILED" : "INVALID_RESPONSE";
    return { success, usage, answer: parsed.text || undefined, responseModel: parsed.responseModel,
      durationMs: Date.now() - started, responseStatus: typeof parsed.status === "string" ? parsed.status : "unknown",
      error, uncertain: !["completed", "incomplete", "failed", "cancelled"].includes(String(parsed.status)) };
  } catch (cause) {
    const error = cause instanceof OpenAiFailure ? cause.code : "UNKNOWN";
    return { success: false, usage: null, error, durationMs: Date.now() - started,
      uncertain: ["NETWORK_ERROR", "TIMEOUT", "CANCELLED", "SERVER_ERROR", "INVALID_RESPONSE", "UNKNOWN"].includes(error) };
  }
}

async function generalCredential() {
  try {
    const key = await getEnabledOpenAiApiKey();
    if (key) return key;
    throw new OpenAiFailure((await getOpenAiAdminState()).configured ? "API_DISABLED" : "KEY_MISSING");
  } catch (error) {
    if (error instanceof OpenAiFailure) throw error;
    throw new OpenAiFailure(error instanceof OpenAiSettingsError ? error.reason ?? "DECRYPTION_ERROR" : "UNKNOWN");
  }
}
export async function listOpenAiModels(signal?: AbortSignal) {
  return requestModelsForOwnerProbe(await generalCredential(), signal);
}

export async function generateOpenAiText(input: { purpose: "ORDER" | "TRANSLATION"; instructions: string; message: string; signal?: AbortSignal }) {
  const started = Date.now(), startedAt = new Date(started).toISOString();
  let model: string | null = null;
  let requestId: string | null = null;
  let priceSnapshot: OpenAiPriceSnapshot | null = null;
  try {
    // TypeScript types are not a runtime authorization boundary. Unknown purposes
    // must not silently inherit the existing translation policy.
    if (input.purpose !== "ORDER" && input.purpose !== "TRANSLATION") throw new OpenAiFailure("SERVICE_DISABLED");
    let context: Awaited<ReturnType<typeof getEnabledOpenAiModelContext>>;
    try { context = await getEnabledOpenAiModelContext(); }
    catch (error) { throw new OpenAiFailure(error instanceof OpenAiSettingsError ? error.reason ?? "DECRYPTION_ERROR" : "UNKNOWN"); }
    if (!context) throw new OpenAiFailure((await getOpenAiAdminState()).configured ? "API_DISABLED" : "KEY_MISSING");
    if (typeof input.instructions !== "string" || typeof input.message !== "string" || input.instructions.length > 20000 || input.message.length > 10000) throw new OpenAiFailure("INVALID_RESPONSE");
    const approved = await db.transaction(async tx => {
      const { settings } = await getAiSettingsForCallInTransaction(tx);
      model = input.purpose === "ORDER" ? settings.orderModel : settings.translationModel;
      const purposeEnabled = input.purpose === "ORDER" ? settings.orderEnabled : settings.translationEnabled;
      if (!purposeEnabled) throw new OpenAiFailure("SERVICE_DISABLED");
      if (!model) throw new OpenAiFailure("MODEL_UNAVAILABLE");
      const policy = await getManagedCallPolicyInTransaction(tx, { modelId:model, purpose:input.purpose, keyGeneration:context.keyGeneration });
      if (!policy.allowed || !policy.priceVersion || policy.modelRevision == null || !policy.inputUsd || !policy.outputUsd || !policy.serviceTier || !policy.priceConditions ||
          policy.cacheStatus !== "PRICED" && policy.cacheStatus !== "UNSUPPORTED") throw new OpenAiFailure("MODEL_UNAVAILABLE");
      const snapshot: OpenAiPriceSnapshot = { modelRevision:policy.modelRevision, priceVersion:policy.priceVersion, inputUsd:policy.inputUsd,
        cachedInputUsd:policy.cachedInputUsd, cacheStatus:policy.cacheStatus, outputUsd:policy.outputUsd,
        serviceTier:policy.serviceTier, conditions:policy.priceConditions, checkedAt:policy.policyCheckedAt };
      const runtime = await getAiRuntimeSettings();
      const runtimeAvailable = input.purpose === "ORDER" ? runtime.orderAvailable : runtime.translationAvailable;
      if (!runtimeAvailable || !runtime.budgetEnforcementReady) throw new OpenAiFailure("SERVICE_DISABLED");
      const timeout = input.purpose === "ORDER" ? settings.orderTimeout : settings.translationTimeout;
      const maxTokens = input.purpose === "ORDER" ? settings.orderTokens : settings.translationTokens;
      // The successful transaction commit is the authorization point. A policy
      // change committed afterwards applies to subsequent authorizations.
      return {model, snapshot, timeout, maxTokens, serviceTier:policy.serviceTier};
    });
    priceSnapshot=approved.snapshot;
    const response = await request(context.key, "responses", { model:approved.model, instructions: input.instructions, input: input.message,
      max_output_tokens: approved.maxTokens, store: false, service_tier: approved.serviceTier }, approved.timeout * 1000, input.signal);
    requestId = response.requestId;
    const parsed = parseOpenAiTextResponse(response.body);
    const ended = Date.now();
    return { text: parsed.text, record: { purpose: input.purpose, requestedModel: model ?? "", responseModel: parsed.responseModel,
      startedAt, endedAt: new Date(ended).toISOString(), durationMs: ended - started, requestId, responseId: parsed.responseId,
      usage: parsed.usage, success: true, error: null, priceSnapshot } satisfies OpenAiCallRecord };
  } catch (cause) {
    const ended = Date.now(), error = cause instanceof OpenAiFailure ? cause.code : "UNKNOWN";
    if (cause instanceof OpenAiFailure) requestId = cause.requestId ?? requestId;
    return { text: null, record: { purpose: input.purpose, requestedModel: model ?? "", responseModel: null,
      startedAt, endedAt: new Date(ended).toISOString(), durationMs: ended - started, requestId, responseId: null,
      usage: null, success: false, error, priceSnapshot } satisfies OpenAiCallRecord };
  }
}
