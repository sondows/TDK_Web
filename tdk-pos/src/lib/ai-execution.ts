import "server-only";
import { createHash } from "node:crypto";
import { reserveAiCost } from "@/lib/ai-cost-reservation";
import { acquireAiDispatch } from "@/lib/ai-dispatch-claim";
import { canonicalRequestDigest } from "@/lib/ai-dispatch-fingerprint";
import { readAiExecution, saveAiEvidence, markAiExecutionUnknown, type ExecutionEvidence, type ExecutionIdentity } from "@/lib/ai-execution-evidence";
import { settleAiCost } from "@/lib/ai-cost-settlement";
import { getCurrentAdminStaff, isDesignatedOwnerStaff } from "@/lib/admin-auth";
import type { AdminAiCallPurpose } from "@/lib/ai-call-purpose";
import { prepareCountedAdminMock, type CountRequest } from "@/lib/ai-admin-token-preflight";

type Input = Omit<ExecutionIdentity, "requestDigest"> & { payload: unknown; expectedModel?: string; expectedOutputTokens?: number };
type MockProvider = (input: { modelId: string; payload: unknown; maxOutputTokens: number }) => Promise<ExecutionEvidence & { generatedResult?: unknown; completionStatus?: "completed" | "incomplete" }>;

/** Test-only entry: no production route, no real provider, and no runtime switch. */
export async function executeStandardMock(input: Input, mockProvider: MockProvider, mockPolicy: () => Promise<void>) {
  if (process.env.NODE_ENV !== "test") throw new Error("MOCK_EXECUTION_DISABLED");
  // Bind a private immutable copy, not a caller-owned object that can change
  // while the reservation or dispatch transaction is waiting on a lock.
  const requestDigest = canonicalRequestDigest(input.payload);
  const payload = JSON.parse(JSON.stringify(input.payload)) as unknown;
  const freeze = (value: unknown): void => {
    if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
  };
  freeze(payload);
  await mockPolicy();
  const identity: ExecutionIdentity = { requestId: input.requestId, purpose: input.purpose, actorStaffId: input.actorStaffId, inputTokenBound: input.inputTokenBound,
    subjectHash: input.subjectHash, idempotencyHash: input.idempotencyHash, requestDigest };
  let state = await readAiExecution(identity);
  let generatedResult: unknown = null;
  let resultStatus: "completed" | "incomplete" | "unconfirmed" = "unconfirmed";
  if (!state) {
    await reserveAiCost({ requestId: identity.requestId, purpose: identity.purpose, actorStaffId: identity.actorStaffId, inputTokenBound: identity.inputTokenBound,
      dispatch: { subjectHash: identity.subjectHash, idempotencyHash: identity.idempotencyHash, requestDigest: identity.requestDigest } });
    state = await readAiExecution(identity);
    if (!state) throw new Error("EXECUTION_INCONSISTENT");
  }
  if (state.state === "SETTLED") return { state: "SETTLED" as const, actualNanoUsd: state.actualNanoUsd, generatedResult: null };
  if (state.state === "RELEASED" || state.state === "UNKNOWN" || state.state === "DISPATCHING") return { state: state.state, actualNanoUsd: null };
  if (state.state === "RESERVED") {
    await mockPolicy();
    if (input.expectedModel !== undefined && (state.modelId !== input.expectedModel || state.outputTokenBound !== input.expectedOutputTokens)) throw new Error("REQUEST_LIMIT_OR_MODEL_MISMATCH");
    const claim = await acquireAiDispatch({ requestId: identity.requestId, purpose: identity.purpose, actorStaffId: identity.actorStaffId, subjectHash: identity.subjectHash, fingerprint: state.fingerprint });
    if (!claim.acquired) return { state: claim.state, actualNanoUsd: null };
    let evidence: ExecutionEvidence;
    try {
      const response = await mockProvider({ modelId: state.modelId, payload, maxOutputTokens: state.outputTokenBound });
      evidence = response;
      resultStatus = response.completionStatus === "completed" ? "completed" : response.completionStatus === "incomplete" ? "incomplete" : "unconfirmed";
      generatedResult = resultStatus === "completed" ? response.generatedResult ?? null : null;
    }
    catch {
      try { await markAiExecutionUnknown(identity, state.fingerprint); } catch { /* DISPATCHING remains non-retryable. */ }
      return { state: "UNKNOWN" as const, actualNanoUsd: null };
    }
    try {
      const saved = await saveAiEvidence(identity, state.fingerprint, evidence);
      if (saved.state === "UNKNOWN") return { state: "UNKNOWN" as const, actualNanoUsd: null };
    } catch {
      try { await markAiExecutionUnknown(identity, state.fingerprint); } catch { /* Stored response or DISPATCHING remains non-retryable. */ }
      return { state: "UNKNOWN" as const, actualNanoUsd: null };
    }
    state = await readAiExecution(identity);
    if (!state) throw new Error("EXECUTION_INCONSISTENT");
  }
  if (state.state !== "RESPONSE_RECEIVED" || !state.evidence) return { state: state.state, actualNanoUsd: null };
  try {
    const settled = await settleAiCost({ requestId: identity.requestId, subjectHash: identity.subjectHash, fingerprint: state.fingerprint, ...state.evidence });
    return { ...settled, generatedResult, resultStatus };
  } catch { return { state: "RESPONSE_RECEIVED" as const, actualNanoUsd: null }; }
}

/** Test-only bridge: the injected mock is never a production transport. */
export async function executeAdminMock(input: { purpose: AdminAiCallPurpose; idempotencyKey: string; payload: unknown }, mockProvider: MockProvider, countInput?: (request: CountRequest) => Promise<unknown>) {
  if (process.env.NODE_ENV !== "test") throw new Error("MOCK_EXECUTION_DISABLED");
  if ((input.purpose !== "ADMIN_TRANSLATION" && input.purpose !== "ADMIN_DESCRIPTION_GENERATION") ||
      typeof input.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,80}$/.test(input.idempotencyKey)) throw new Error("INVALID_REQUEST");
  const authorize = async () => {
    const member = await getCurrentAdminStaff();
    if (!member || !await isDesignatedOwnerStaff(member.staffId)) throw new Error("ADMIN_AUTH_REQUIRED");
    return member.staffId;
  };
  const staffId = await authorize();
  const digest = (value: string) => createHash("sha256").update(value).digest("hex");
  const subjectHash = digest(`admin-subject-v1:${staffId}`), idempotencyHash = digest(`admin-idempotency-v1:${input.idempotencyKey}`);
  const hex = digest(`admin-request-v1:${subjectHash}:${idempotencyHash}`);
  const requestId = `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
  const prepared = countInput ? await prepareCountedAdminMock(input.payload as CountRequest, countInput) : null;
  const payload = prepared?.providerRequest ?? input.payload;
  const serialized = JSON.stringify(payload);
  if (typeof serialized !== "string" || Buffer.byteLength(serialized, "utf8") > 4096) throw new Error("MOCK_INPUT_TOO_LARGE");
  // This bound is solely for synthetic mock payloads, not a provider token estimate.
  const inputTokenBound = prepared?.inputTokenBound ?? Buffer.byteLength(serialized, "utf8") + 100;
  return executeStandardMock({ requestId, purpose: input.purpose, actorStaffId: staffId, inputTokenBound, subjectHash, idempotencyHash, payload,
    ...(prepared ? { expectedModel: prepared.providerRequest.model, expectedOutputTokens: prepared.outputTokenBound } : {}) }, mockProvider,
    async () => { if (await authorize() !== staffId) throw new Error("ADMIN_AUTH_REQUIRED"); });
}
