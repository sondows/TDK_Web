import "server-only";
import { createHash } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { db, pool } from "@/db";
import type { RowDataPacket } from "mysql2";
import { systemSettings } from "@/db/schema";
import { getCurrentAdminStaff, requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { executeAccessCounted, type AssistantProviderResult } from "@/lib/ai-access-counted-mock";
import { getAssistantPolicy } from "@/lib/ai-assistant-policy";
import { resolveAiCustomerAccess } from "@/lib/ai-customer-access";
import { loadAiTurnAnswer, loadRecentAiTurns, saveAiTurnInTransaction } from "@/lib/ai-conversation-store";
import { canonicalRequestDigest } from "@/lib/ai-dispatch-fingerprint";
import { getManagedCallPolicyInTransaction } from "@/lib/ai-model-management";
import { loadPublicAiRequestData } from "@/lib/ai-public-request";
import { aiResponsesEnvelope, buildAssistantResponsesRequest, validateAiQuestion, type AiConversationPair } from "@/lib/ai-public-request-model";
import { getAiRuntimeSettings, getAiSettingsForCallInTransaction } from "@/lib/ai-settings";
import { resolveAiStaffIdentity } from "@/lib/ai-staff-identity";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { getEnabledOpenAiModelContext, OpenAiSettingsError } from "@/lib/openai-api-settings";
import { requestAssistantResponses } from "@/lib/openai-provider";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Surface = "CUSTOMER" | "POS" | "HOS" | "ADMIN";
type Subject = { type: "TABLE" | "EXTERNAL" | "STAFF" | "ADMIN"; subjectId: number };
type Question = { question: string; language: "ko" | "en" | "ja" | "zh-CN" | "zh-TW"; idempotencyKey: string; conversationId?: string };
type OwnedHistory = { owner: Subject; pairs: readonly AiConversationPair[] };
type Provider = (request: ReturnType<typeof buildAssistantResponsesRequest>) => Promise<AssistantProviderResult>;
const digest = (text: string) => createHash("sha256").update(text).digest("hex");

async function authorizeIdentity(tx: Tx, surface: Surface, request: Request) {
  let access: Subject | null;
  if (surface === "CUSTOMER") {
    access = await resolveAiCustomerAccess(request, tx);
  } else if (surface === "ADMIN") {
    if (await requireOwnerSecurityAccess(tx)) throw new Error("ADMIN_AUTH_REQUIRED");
    const owner = await getCurrentAdminStaff(tx);
    access = owner ? { type: "ADMIN", subjectId: owner.staffId } : null;
  } else {
    access = await resolveAiStaffIdentity(surface, tx);
  }
  if (!access || !Number.isSafeInteger(access.subjectId) || access.subjectId <= 0) throw new Error("AI_AUTH_REQUIRED");
  return access;
}

async function authorize(tx: Tx, surface: Surface, request: Request) {
  const access = await authorizeIdentity(tx, surface, request);

  const { settings, configuredOutput } = await getAiSettingsForCallInTransaction(tx);
  const purpose = access.type === "STAFF" ? "TRANSLATION" as const : "ORDER" as const;
  const model = purpose === "TRANSLATION" ? settings.translationModel : settings.orderModel;
  if (!model) throw new Error("AI_MODEL_MISSING");
  if (access.type === "STAFF" && !settings.translationEnabled ||
      access.type === "TABLE" && (!settings.orderEnabled || !settings.tableEnabled) ||
      access.type === "EXTERNAL" && (!settings.orderEnabled || !settings.entranceEnabled)) throw new Error("AI_PURPOSE_DISABLED");

  if (surface === "CUSTOMER" && process.env.DB_NAME === "TDK_POS" && process.env.NODE_ENV === "production") {
    const displayRows = await tx.select({ key:systemSettings.settingKey, value:systemSettings.settingValue }).from(systemSettings)
      .where(inArray(systemSettings.settingKey, ["qr_order_menu_ai_display", "qr_order_history_ai_display"])).for("update");
    const display = new Map(displayRows.map(row => [row.key, row.value]));
    const orderVisible = !display.has("qr_order_menu_ai_display") || display.get("qr_order_menu_ai_display") === "1";
    const homeVisible = display.get("qr_order_history_ai_display") === "1";
    if (!orderVisible && !(access.type === "TABLE" && homeVisible)) throw new Error("AI_PURPOSE_DISABLED");
  }

  const [key] = await tx.select({ value: systemSettings.settingValue }).from(systemSettings)
    .where(eq(systemSettings.settingKey, "api_openai_v1_meta"));
  const meta = JSON.parse(key?.value ?? "null");
  const generation = meta?.keyGeneration;
  if (meta?.enabled !== true || !Number.isInteger(meta.parts) || meta.parts < 1 || meta.parts > 4 ||
      !Number.isSafeInteger(generation) || generation < 0) throw new Error("API_ACCESS_UNCONFIRMED");
  const policy = await getManagedCallPolicyInTransaction(tx, { modelId: model, purpose, keyGeneration: generation });
  if (!policy.allowed || policy.modelRevision === null) throw new Error("AI_MODEL_INELIGIBLE");
  return {
    access, purpose, model, priceVersion: policy.priceVersion, modelRevision: policy.modelRevision, generation,
    costControl:{prepaid:settings.prepaidBilling,dailyBudgetUsd:settings.dailyBudgetUsd,monthlyBudgetUsd:settings.monthlyBudgetUsd,
      inputUsd:policy.inputUsd,cachedInputUsd:policy.cachedInputUsd,cacheStatus:policy.cacheStatus,outputUsd:policy.outputUsd},
    legacyOutput: configuredOutput[purpose] ? (purpose === "ORDER" ? settings.orderTokens : settings.translationTokens) : undefined,
    effort: purpose === "ORDER" ? settings.orderReasoningEffort : undefined,
    timeout: purpose === "ORDER" ? settings.orderTimeout : settings.translationTimeout,
  };
}

export function isOwnerModelTestEnabled() {
  return process.env.DB_NAME === "TDK_POS_TEST" &&
    (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "production") &&
    process.env.AI_ASSISTANT_PAID_TEST_ENABLED === "true";
}

async function execute(surface: Surface, request: Request, input: Question, mockProvider?: Provider, history?: OwnedHistory) {
  if (mockProvider && (process.env.NODE_ENV !== "test" || process.env.DB_NAME !== "TDK_POS_TEST")) throw new Error("MOCK_EXECUTION_DISABLED");
  if (!mockProvider) {
    if (surface === "ADMIN") {
      if (!isOwnerModelTestEnabled()) throw new OpenAiSettingsError("관리자 유료 모델 테스트가 승인되지 않았습니다.");
    } else {
      const runtime = await getAiRuntimeSettings();
      const paidCustomerTest = surface === "CUSTOMER" && runtime.customerPaidTestEnabled && runtime.apiReady &&
        runtime.settings.orderEnabled && Boolean(runtime.settings.orderModel);
      if (!(surface === "CUSTOMER" ? paidCustomerTest || runtime.apiReady && runtime.orderAvailable : runtime.translationAvailable)) {
        throw new Error("AI_PURPOSE_DISABLED");
      }
    }
  }
  const { question, idempotencyKey, language, conversationId } = input;
  if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,80}$/.test(idempotencyKey)) throw new Error("INVALID_IDEMPOTENCY_KEY");
  if (typeof question !== "string" || !["ko", "en", "ja", "zh-CN", "zh-TW"].includes(language)) throw new Error("INVALID_AI_INPUT");
  const identity = await db.transaction(tx => authorizeIdentity(tx, surface, request));
  if (conversationId !== undefined && (!/^[A-Za-z0-9_-]{16,80}$/.test(conversationId) || identity.type === "ADMIN")) throw new Error("INVALID_CONVERSATION");
  const owner = identity.type === "ADMIN" ? null : { type: identity.type, subjectId: identity.subjectId };
  const subjectHash = digest(`ai-assistant:${identity.type}:${identity.subjectId}`);
  const idempotencyHash = digest(idempotencyKey);
  const requestId = `assistant_${idempotencyHash}`;
  const purpose = identity.type === "STAFF" ? "TRANSLATION" : "ORDER";
  const stableFingerprint = canonicalRequestDigest({ version: 1, subjectHash, purpose, question, language, conversationId: conversationId ?? null });
  const [existing] = await pool.execute<RowDataPacket[]>("SELECT state,subject_hash,access_type,fingerprint FROM ai_usage_requests WHERE request_id=?", [requestId]);
  if (existing.length) {
    if (existing[0].subject_hash !== subjectHash || existing[0].access_type !== identity.type || existing[0].fingerprint !== stableFingerprint) throw new Error("REQUEST_CONFLICT");
    const state = String(existing[0].state);
    return { state, duplicate: true, response: null, answer: owner && conversationId && state === "SUCCEEDED" ? await loadAiTurnAnswer(owner, requestId, conversationId) : null, modelId: null, reasoningEffort: null, priceVersion: null };
  }
  const approved = await db.transaction(tx => authorize(tx, surface, request));
  if (approved.access.type !== identity.type || approved.access.subjectId !== identity.subjectId) throw new Error("AI_AUTHORIZATION_CHANGED");
  const policy = await getAssistantPolicy(approved.legacyOutput);
  validateAiQuestion(question, policy.maxQuestionChars);
  const credential = mockProvider ? null : await getEnabledOpenAiModelContext();
  if (!mockProvider && (!credential || credential.keyGeneration !== approved.generation)) throw new Error("API_ACCESS_UNCONFIRMED");
  const storedHistory = owner && conversationId ? await loadRecentAiTurns(owner, conversationId, policy.historyPairs) : undefined;

  const sameOwner = history?.owner.type === approved.access.type && history.owner.subjectId === approved.access.subjectId;
  const payload = surface === "ADMIN"
    ? Object.freeze({
        ...aiResponsesEnvelope(approved.model, policy.maxOutputTokens, approved.effort),
        instructions: "Answer the question concisely. If the question is OK, reply with OK.",
        input: question,
      })
    : buildAssistantResponsesRequest({
        ...await loadPublicAiRequestData(), policy, language, question, trustedHistory: storedHistory ?? (sameOwner ? history.pairs : undefined),
      }, surface === "CUSTOMER" ? "CUSTOMER" : "STAFF", approved.model, approved.effort);
  const inputBytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
  if (inputBytes > policy.maxInputBytes) throw new Error("AI_CONTEXT_TOO_LARGE");

  const provider = mockProvider ?? ((payload: ReturnType<typeof buildAssistantResponsesRequest>) =>
    requestAssistantResponses(credential!.key, payload, approved.timeout * 1000));
  const result = await executeAccessCounted({
    requestId,
    subjectHash, idempotencyHash, requestDigest: canonicalRequestDigest(payload),
    purpose: approved.purpose, modelId: approved.model, priceVersion: approved.priceVersion,
    inputBytes, outputTokenBound: payload.max_output_tokens,costControl:approved.costControl,
  }, async () => approved.access, () => provider(payload), {
    expectedPolicyRevision: policy.revision, stableFingerprint, providerKind: mockProvider ? "MOCK" : "REAL",
    ...(owner && conversationId ? { afterSuccess: async (connection: Parameters<typeof saveAiTurnInTransaction>[0], response: { answer?: string }) => {
      await saveAiTurnInTransaction(connection, owner, { requestId, conversationId, question, answer: response.answer ?? "" });
    } } : {}),
    recheck: async connection => {
      const tx = drizzle({ client: connection }) as unknown as Tx;
      const current = await authorize(tx, surface, request);
      if (current.access.type !== approved.access.type || current.access.subjectId !== approved.access.subjectId ||
          current.model !== approved.model || current.priceVersion !== approved.priceVersion ||
          current.modelRevision !== approved.modelRevision || current.generation !== approved.generation ||
          current.effort !== approved.effort || current.legacyOutput !== approved.legacyOutput ||
          current.timeout !== approved.timeout || JSON.stringify(current.costControl)!==JSON.stringify(approved.costControl)) throw new Error("AI_AUTHORIZATION_CHANGED");
    },
  });
  return { ...result, answer: owner && conversationId
    ? result.state === "SUCCEEDED" ? await loadAiTurnAnswer(owner, requestId, conversationId) : null
    : result.response?.answer ?? null, modelId: approved.model, reasoningEffort: approved.effort ?? null, priceVersion: approved.priceVersion };
}

// Surface and optional history come from server callers. They are never parsed from the question body.
export function executeCustomerAssistantMock(request: Request, input: Question, provider: Provider, history?: OwnedHistory) {
  return execute("CUSTOMER", request, input, provider, history);
}

export function executeStaffAssistantMock(program: "POS" | "HOS", request: Request, input: Question, provider: Provider, history?: OwnedHistory) {
  if (program !== "POS" && program !== "HOS") throw new Error("INVALID_STAFF_PROGRAM");
  return execute(program, request, input, provider, history);
}

function checkAdminOrigin(request: Request, mock = false) {
  const origin = request.headers.get("origin");
  const protocol = origin && URL.canParse(origin) ? new URL(origin).protocol : null;
  const secure = (protocol === "https:" && hasVerifiedExternalHttpsIngress(request.headers)) ||
    (mock && protocol === "http:" && hasVerifiedLocalDevelopmentIngress(request.headers));
  if (request.method !== "POST" || !secure || !isSameOriginRequest(request)) throw new Error("ORIGIN_UNTRUSTED");
}

export function executeSelectedModelTestMock(request: Request, idempotencyKey: string, provider: Provider) {
  checkAdminOrigin(request, true);
  return execute("ADMIN", request, { question: "OK", language: "ko", idempotencyKey }, provider);
}

export function executeCustomerAssistant(request: Request, input: Question) {
  return execute("CUSTOMER", request, input);
}

export function executeStaffAssistant(program: "POS" | "HOS", request: Request, input: Question) {
  if (program !== "POS" && program !== "HOS") throw new Error("INVALID_STAFF_PROGRAM");
  return execute(program, request, input);
}

export function executeSelectedModelTest(request: Request, question: string, idempotencyKey: string) {
  checkAdminOrigin(request);
  return execute("ADMIN", request, { question, language: "ko", idempotencyKey });
}
