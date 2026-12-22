import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { pool } from "@/db";
import { dispatchBinding } from "@/lib/ai-dispatch-fingerprint";
import type { AiCallPurpose } from "@/lib/ai-call-purpose";

type Usage = { inputTokens: number; cachedInputTokens: number; outputTokens: number; reasoningTokens: number | null };
type Request = { requestId: string; subjectHash: string; idempotencyHash: string; requestDigest: string; purpose: AiCallPurpose;
  modelId: string; priceVersion: number; inputTokenBound: number; outputTokenBound: number };
type Row = RowDataPacket & { request_id: string; idempotency_hash: string; subject_hash: string; fingerprint: string; state: string };

function validUsage(usage: Usage | null): usage is Usage {
  const valid = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 4294967295;
  return !!usage && valid(usage.inputTokens) && valid(usage.cachedInputTokens) && valid(usage.outputTokens) &&
    (usage.reasoningTokens === null || valid(usage.reasoningTokens)) && usage.cachedInputTokens <= usage.inputTokens &&
    (usage.reasoningTokens === null || usage.reasoningTokens <= usage.outputTokens);
}

/** Isolated provider mock only. Eligibility, token enforcement and counters are prerequisites for any future real caller. */
export async function executeUsageMock(input: Request, provider: () => Promise<{ usage: Usage | null; success: boolean }>) {
  if (process.env.NODE_ENV !== "test") throw new Error("MOCK_EXECUTION_DISABLED");
  if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(input.requestId) || !/^[A-Za-z0-9_.:-]{1,160}$/.test(input.modelId) ||
      !["ORDER", "TRANSLATION", "ADMIN_DESCRIPTION_GENERATION", "ADMIN_TRANSLATION"].includes(input.purpose)) throw new Error("INVALID_REQUEST");
  const binding = dispatchBinding(input);
  try {
    await pool.execute(`INSERT INTO ai_usage_requests
      (request_id,idempotency_hash,subject_hash,fingerprint,model_id,purpose,price_version,state,created_at,provider_kind)
      VALUES (?,?,?,?,?,?,?,'DISPATCHING',UTC_TIMESTAMP(6),'MOCK')`,
    [input.requestId, binding.idempotencyHash, binding.subjectHash, binding.fingerprint, input.modelId, input.purpose, input.priceVersion]);
  } catch (error) {
    if ((error as { code?: string }).code !== "ER_DUP_ENTRY") throw error;
    const [rows] = await pool.execute<Row[]>("SELECT request_id,idempotency_hash,subject_hash,fingerprint,state FROM ai_usage_requests WHERE request_id=? OR idempotency_hash=?", [input.requestId, binding.idempotencyHash]);
    if (rows.length !== 1 || rows[0].request_id !== input.requestId || rows[0].idempotency_hash !== binding.idempotencyHash || rows[0].subject_hash !== binding.subjectHash || rows[0].fingerprint !== binding.fingerprint) throw new Error("REQUEST_CONFLICT");
    return { state: rows[0].state, duplicate: true };
  }
  let result: { usage: Usage | null; success: boolean };
  try { result = await provider(); }
  catch {
    await pool.execute("UPDATE ai_usage_requests SET state='UNKNOWN',completed_at=UTC_TIMESTAMP(6) WHERE request_id=? AND state='DISPATCHING'", [input.requestId]);
    return { state: "UNKNOWN", duplicate: false };
  }
  const usage = validUsage(result.usage) ? result.usage : null;
  const state = result.success ? "SUCCEEDED" : "FAILED";
  const [updated] = await pool.execute<ResultSetHeader>(`UPDATE ai_usage_requests SET state=?,usage_confirmed=?,input_tokens=?,cached_input_tokens=?,output_tokens=?,reasoning_tokens=?,completed_at=UTC_TIMESTAMP(6) WHERE request_id=? AND state='DISPATCHING'`,
    [state, usage ? 1 : 0, usage?.inputTokens ?? null, usage?.cachedInputTokens ?? null, usage?.outputTokens ?? null, usage?.reasoningTokens ?? null, input.requestId]);
  if (updated.affectedRows !== 1) throw new Error("USAGE_STATE_CONFLICT");
  return { state, duplicate: false };
}
