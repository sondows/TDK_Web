import "server-only";
import { createHash } from "node:crypto";
import { drizzle } from "drizzle-orm/mysql2";
import { db } from "@/db";
import { getCurrentAdminStaff, isDesignatedOwnerStaff, requireOwnerSecurityAccess } from "@/lib/admin-auth";
import { hasVerifiedExternalHttpsIngress, hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";
import { isSameOriginRequest } from "@/lib/kds-device";
import { getAdminCostContext } from "@/lib/ai-cost-reservation-context";
import { canonicalRequestDigest } from "@/lib/ai-dispatch-fingerprint";
import { getAssistantPolicy } from "@/lib/ai-assistant-policy";
import { executeAccessCountedMock } from "@/lib/ai-access-counted-mock";
import type { AdminAiCallPurpose } from "@/lib/ai-call-purpose";

type Usage = { inputTokens: number; cachedInputTokens: number; outputTokens: number; reasoningTokens: number | null };
type ProviderRequest = Readonly<{ model: string; instructions: string; input: string; max_output_tokens: number; store: false; service_tier: "default" }>;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");

/** Integration exercise only: no real transport or production caller. */
export async function executeQuestionAdminMock(request: Request, input: { purpose: AdminAiCallPurpose; idempotencyKey: string; instructions: string; input: string },
  provider: (request: ProviderRequest) => Promise<{ success: boolean; usage: Usage | null }>) {
  if (process.env.NODE_ENV !== "test") throw new Error("MOCK_EXECUTION_DISABLED");
  if (!input || !["ADMIN_TRANSLATION", "ADMIN_DESCRIPTION_GENERATION"].includes(input.purpose) || !/^[A-Za-z0-9_-]{16,80}$/.test(input.idempotencyKey)) throw new Error("INVALID_REQUEST");
  const { purpose, idempotencyKey, instructions, input: question } = input;
  if (await requireOwnerSecurityAccess()) throw new Error("ADMIN_AUTH_REQUIRED");
  let secure = false;
  try {
    const protocol = new URL(request.headers.get("origin") ?? "").protocol;
    secure = isSameOriginRequest(request) && ((protocol === "https:" && hasVerifiedExternalHttpsIngress(request.headers)) || (protocol === "http:" && hasVerifiedLocalDevelopmentIngress(request.headers)));
  } catch { /* Invalid origin must fail closed. */ }
  if (!secure) throw new Error("ORIGIN_UNTRUSTED");
  const actor = await getCurrentAdminStaff();
  if (!actor || !await isDesignatedOwnerStaff(actor.staffId)) throw new Error("ADMIN_AUTH_REQUIRED");
  const context = await db.transaction(tx => getAdminCostContext(tx, purpose, actor.staffId));
  const policy = await getAssistantPolicy();
  if (typeof instructions !== "string" || !instructions.trim() || typeof question !== "string" || !question.trim()) throw new Error("INVALID_AI_INPUT");
  if (Array.from(question).length > policy.maxQuestionChars) throw new Error("QUESTION_TOO_LONG");
  const outputBound = Math.min(context.outputTokenBound, policy.maxOutputTokens);
  if (!Number.isSafeInteger(outputBound) || outputBound < 1) throw new Error("OUTPUT_LIMIT_UNCONFIRMED");
  const providerRequest: ProviderRequest = Object.freeze({ model: context.modelId, instructions, input: question, max_output_tokens: outputBound, store: false, service_tier: "default" });
  const inputBytes = Buffer.byteLength(JSON.stringify(providerRequest), "utf8");
  if (inputBytes > policy.maxInputBytes) throw new Error("AI_CONTEXT_TOO_LARGE");
  const requestDigest = canonicalRequestDigest(providerRequest);
  const subjectHash = hash(`admin-subject-v1:${actor.staffId}`), idempotencyHash = hash(`admin-idempotency-v1:${idempotencyKey}`);
  const requestId = `q_${hash(`${subjectHash}:${idempotencyHash}`).slice(0, 48)}`;
  return executeAccessCountedMock({ requestId, subjectHash, idempotencyHash, requestDigest, purpose,
    modelId: context.modelId, priceVersion: context.priceVersion, inputBytes, outputTokenBound: outputBound },
  async () => ({ type: "ADMIN", subjectId: actor.staffId }), () => provider(providerRequest), {
    expectedPolicyRevision: policy.revision,
    recheck: async connection => {
      // Existing model/auth policy takes row locks on this same transaction/connection.
      const tx = drizzle({ client: connection }) as unknown as Parameters<typeof getAdminCostContext>[0];
      const current = await getAdminCostContext(tx, purpose, actor.staffId);
      if (current.modelId !== context.modelId || current.priceVersion !== context.priceVersion || current.modelRevision !== context.modelRevision ||
          current.keyGeneration !== context.keyGeneration || current.outputTokenBound !== context.outputTokenBound) throw new Error("MODEL_POLICY_CHANGED");
    },
  });
}
