import "server-only";
import { createHash } from "node:crypto";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "@/db";
import { dispatchBinding } from "@/lib/ai-dispatch-fingerprint";
import { decodeQuestionLimits } from "@/lib/ai-question-limit-model";
import type { AiCallPurpose } from "@/lib/ai-call-purpose";

type Request = { requestId: string; subjectHash: string; idempotencyHash: string; requestDigest: string; purpose: AiCallPurpose;
  modelId: string; priceVersion: number; inputTokenBound: number; outputTokenBound: number };
type Usage = { inputTokens: number; cachedInputTokens: number; outputTokens: number; reasoningTokens: number | null };
type Policy = { sessionId: number | null };
type Row = RowDataPacket & { request_id: string; idempotency_hash: string; subject_hash: string; fingerprint: string; state: string };
type TestOptions = { settingKey?: string; day?: () => Promise<string>; recheck?: (connection: PoolConnection) => Promise<void>; afterCounters?: (connection: PoolConnection) => Promise<void> };

function checkUsage(u: Usage | null): u is Usage {
  const valid = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 4294967295;
  return !!u && valid(u.inputTokens) && valid(u.cachedInputTokens) && valid(u.outputTokens) &&
    (u.reasoningTokens === null || valid(u.reasoningTokens)) && u.cachedInputTokens <= u.inputTokens &&
    (u.reasoningTokens === null || u.reasoningTokens <= u.outputTokens);
}
async function seoulDay(connection: PoolConnection, options: TestOptions) {
  if (options.day) return options.day();
  const [rows] = await connection.query<RowDataPacket[]>("SELECT DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 9 HOUR),'%Y-%m-%d') AS day_key");
  return String(rows[0]?.day_key);
}

/** Test-only: policy must authenticate and validate the complete request before returning. */
export async function executeCountedUsageMock(input: Request, verify: () => Promise<Policy>, provider: () => Promise<{ success: boolean; usage: Usage | null }>, options: TestOptions = {}) {
  if (process.env.NODE_ENV !== "test") throw new Error("MOCK_EXECUTION_DISABLED");
  if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(input.requestId) || !/^[A-Za-z0-9_.:-]{1,160}$/.test(input.modelId) || !["ORDER", "TRANSLATION", "ADMIN_DESCRIPTION_GENERATION", "ADMIN_TRANSLATION"].includes(input.purpose)) throw new Error("INVALID_REQUEST");
  const policy = await verify();
  // Only ORDER currently represents a customer request. Other purposes have no session limit.
  const customer = input.purpose === "ORDER";
  if (customer && (!Number.isSafeInteger(policy.sessionId) || Number(policy.sessionId) <= 0) || !customer && policy.sessionId !== null) throw new Error("SESSION_UNCONFIRMED");
  const rawBinding = dispatchBinding(input);
  const binding = { ...rawBinding, fingerprint: createHash("sha256").update(JSON.stringify([rawBinding.fingerprint, policy.sessionId])).digest("hex") };
  const settingKey = options.settingKey ?? "ai_question_limits_v1";
  let duplicate: string | null = null;
  for (let attempt = 0; ; attempt++) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      if (options.recheck) await options.recheck(connection);
      try {
        await connection.execute(`INSERT INTO ai_usage_requests (request_id,idempotency_hash,subject_hash,fingerprint,model_id,purpose,price_version,state,created_at,provider_kind) VALUES (?,?,?,?,?,?,?,'DISPATCHING',UTC_TIMESTAMP(6),'MOCK')`,
          [input.requestId, binding.idempotencyHash, binding.subjectHash, binding.fingerprint, input.modelId, input.purpose, input.priceVersion]);
      } catch (error) {
        if ((error as { code?: string }).code !== "ER_DUP_ENTRY") throw error;
        const [rows] = await connection.execute<Row[]>("SELECT request_id,idempotency_hash,subject_hash,fingerprint,state FROM ai_usage_requests WHERE request_id=? OR idempotency_hash=? FOR UPDATE", [input.requestId, binding.idempotencyHash]);
        if (rows.length !== 1 || rows[0].request_id !== input.requestId || rows[0].idempotency_hash !== binding.idempotencyHash || rows[0].subject_hash !== binding.subjectHash || rows[0].fingerprint !== binding.fingerprint) throw new Error("REQUEST_CONFLICT");
        duplicate = rows[0].state;
        await connection.rollback();
        break;
      }
      const [settings] = await connection.execute<RowDataPacket[]>("SELECT setting_value FROM system_settings WHERE setting_key=? FOR UPDATE", [settingKey]);
      const limits = decodeQuestionLimits(settings[0]?.setting_value);
      if (limits.daily === null || customer && limits.session === null) throw new Error("QUESTION_LIMIT_UNSET");
      const day = await seoulDay(connection, options);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("INVALID_DAY");
      await connection.execute("INSERT INTO ai_question_daily_counts (seoul_day,call_count) VALUES (?,0) ON DUPLICATE KEY UPDATE call_count=call_count", [day]);
      const [daily] = await connection.execute<RowDataPacket[]>("SELECT call_count FROM ai_question_daily_counts WHERE seoul_day=? FOR UPDATE", [day]);
      if (Number(daily[0].call_count) >= limits.daily) throw new Error("DAILY_QUESTION_LIMIT");
      if (customer) {
        await connection.execute("INSERT INTO ai_question_session_counts (session_id,call_count) VALUES (?,0) ON DUPLICATE KEY UPDATE call_count=call_count", [policy.sessionId]);
        const [session] = await connection.execute<RowDataPacket[]>("SELECT call_count FROM ai_question_session_counts WHERE session_id=? FOR UPDATE", [policy.sessionId]);
        if (Number(session[0].call_count) >= limits.session!) throw new Error("SESSION_QUESTION_LIMIT");
      }
      await connection.execute("UPDATE ai_question_daily_counts SET call_count=call_count+1 WHERE seoul_day=?", [day]);
      if (customer) await connection.execute("UPDATE ai_question_session_counts SET call_count=call_count+1 WHERE session_id=?", [policy.sessionId]);
      if (options.afterCounters) await options.afterCounters(connection);
      if (await seoulDay(connection, options) !== day) throw new Error("QUESTION_DAY_CHANGED");
      await connection.commit();
      break;
    } catch (error) {
      await connection.rollback();
      if (attempt < 2 && error instanceof Error && (error.message === "QUESTION_DAY_CHANGED" || ["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes((error as Error & { code?: string }).code ?? ""))) continue;
      throw error;
    } finally { connection.release(); }
  }
  if (duplicate !== null) return { state: duplicate, duplicate: true };
  let response: { success: boolean; usage: Usage | null };
  try { response = await provider(); }
  catch {
    await pool.execute("UPDATE ai_usage_requests SET state='UNKNOWN',completed_at=UTC_TIMESTAMP(6) WHERE request_id=? AND state='DISPATCHING'", [input.requestId]);
    return { state: "UNKNOWN", duplicate: false };
  }
  const usage = checkUsage(response.usage) ? response.usage : null, state = response.success ? "SUCCEEDED" : "FAILED";
  const [result] = await pool.execute<ResultSetHeader>("UPDATE ai_usage_requests SET state=?,usage_confirmed=?,input_tokens=?,cached_input_tokens=?,output_tokens=?,reasoning_tokens=?,completed_at=UTC_TIMESTAMP(6) WHERE request_id=? AND state='DISPATCHING'", [state, usage ? 1 : 0, usage?.inputTokens ?? null, usage?.cachedInputTokens ?? null, usage?.outputTokens ?? null, usage?.reasoningTokens ?? null, input.requestId]);
  if (result.affectedRows !== 1) throw new Error("USAGE_STATE_CONFLICT");
  return { state, duplicate: false };
}
