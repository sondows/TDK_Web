import "server-only";
import { createHash } from "node:crypto";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "@/db";
import { dispatchByteBinding } from "@/lib/ai-dispatch-fingerprint";
import { DEFAULT_ASSISTANT_POLICY } from "@/lib/ai-assistant-policy-model";
import type { AiCallPurpose } from "@/lib/ai-call-purpose";
import { actualCostNanoUsd } from "@/lib/ai-cost-settlement-model";
import { maxRequestCostNanoUsd, usdBudgetToNano } from "@/lib/ai-cost-control-model";
import { seoulBudgetDay, seoulBudgetPeriod } from "@/lib/ai-cost-reservation-model";

type Access = { type: "TABLE" | "EXTERNAL" | "STAFF" | "ADMIN"; subjectId: number };
type Input = { requestId: string; subjectHash: string; idempotencyHash: string; requestDigest: string; purpose: AiCallPurpose; modelId: string; priceVersion: number | null; inputBytes: number; outputTokenBound: number;
  costControl?: { prepaid: boolean; dailyBudgetUsd: string | null; monthlyBudgetUsd: string | null; inputUsd: string | null; cachedInputUsd: string | null; cacheStatus: "PRICED" | "UNSUPPORTED" | "UNKNOWN" | null; outputUsd: string | null } };
type Usage = { inputTokens: number; cachedInputTokens: number; outputTokens: number; reasoningTokens: number | null };
export type AssistantProviderResult = {
  success: boolean; usage: Usage | null; answer?: string;
  responseModel?: string | null; durationMs?: number; error?: string | null;
  responseStatus?: string; uncertain?: boolean;
};
type ProviderResult = AssistantProviderResult;
type Options = { recheck?: (connection: PoolConnection) => Promise<void>; afterCounters?: (connection: PoolConnection) => Promise<void>; afterSuccess?: (connection: PoolConnection, response: ProviderResult) => Promise<void>; day?: () => Promise<string>; expectedPolicyRevision?: number; stableFingerprint?: string; providerKind?: "REAL" | "MOCK" };

function costNano(usage: Usage | null, priceVersion: number | null, rates: NonNullable<Input["costControl"]>): string | null {
  if (!usage || !priceVersion || !rates.inputUsd || !rates.outputUsd || rates.cacheStatus === "UNKNOWN" || rates.cacheStatus === null) return null;
  try { return actualCostNanoUsd({ priceVersion, inputUsd:rates.inputUsd, cachedInputUsd:rates.cacheStatus === "PRICED" ? rates.cachedInputUsd : null,
    outputUsd:rates.outputUsd, inputTokens:usage.inputTokens, cachedInputTokens:usage.cachedInputTokens, outputTokens:usage.outputTokens,
    reasoningTokens:usage.reasoningTokens, totalTokens:null, additionalChargesExcluded:true }); } catch { return null; }
}

async function assertConfiguredCostBudget(connection:PoolConnection, input:Input, reservation:string) {
  const control=input.costControl;
  if (!control || control.prepaid || control.dailyBudgetUsd===null && control.monthlyBudgetUsd===null) return;
  const day=seoulBudgetDay(new Date()), month=seoulBudgetPeriod(new Date());
  const dailyLimit=usdBudgetToNano(control.dailyBudgetUsd), monthlyLimit=usdBudgetToNano(control.monthlyBudgetUsd);
  const startsAt=monthlyLimit!==null?month.startsAtUtc:day.startsAtUtc;
  const [rows]=await connection.execute<RowDataPacket[]>(`SELECT (u.created_at>=?) AS within_day,u.state,u.usage_confirmed,u.input_tokens,u.cached_input_tokens,u.output_tokens,u.reasoning_tokens,u.price_version,
      u.reserved_cost_nano_usd,u.actual_cost_nano_usd,p.input_usd,p.cached_input_usd,p.cache_status,p.output_usd
    FROM ai_usage_requests u LEFT JOIN ai_model_prices p ON p.model_id=u.model_id AND p.price_version=u.price_version
    WHERE u.created_at>=? AND u.created_at<UTC_TIMESTAMP(6) AND (u.provider_kind IS NULL OR u.provider_kind='REAL') FOR UPDATE`,[day.startsAtUtc,startsAt]);
  let dailyUsed=BigInt(0),monthlyUsed=BigInt(0);
  for(const row of rows){
    let amount:bigint|null=null;
    if(row.actual_cost_nano_usd!==null) {
      if(!/^(0|[1-9]\d{0,29})$/.test(String(row.actual_cost_nano_usd))) throw new Error("COST_UNCONFIRMED");
      amount=BigInt(String(row.actual_cost_nano_usd));
    } else if(Number(row.usage_confirmed)===1 && row.price_version!==null && row.input_usd!==null && row.output_usd!==null) {
      const recalculated=costNano({inputTokens:Number(row.input_tokens),cachedInputTokens:Number(row.cached_input_tokens),outputTokens:Number(row.output_tokens),reasoningTokens:row.reasoning_tokens===null?null:Number(row.reasoning_tokens)},Number(row.price_version),
        {prepaid:false,dailyBudgetUsd:null,monthlyBudgetUsd:null,inputUsd:String(row.input_usd),cachedInputUsd:row.cached_input_usd===null?null:String(row.cached_input_usd),cacheStatus:row.cache_status as "PRICED"|"UNSUPPORTED"|"UNKNOWN",outputUsd:String(row.output_usd)});
      amount=recalculated===null?null:BigInt(recalculated);
    }
    if(amount===null && ["SUCCEEDED","UNKNOWN","DISPATCHING"].includes(String(row.state))){
      if(row.reserved_cost_nano_usd===null || !/^(0|[1-9]\d{0,29})$/.test(String(row.reserved_cost_nano_usd))) throw new Error("COST_UNCONFIRMED");
      amount=BigInt(String(row.reserved_cost_nano_usd));
    }
    if(amount!==null){if(dailyLimit!==null&&Number(row.within_day)===1)dailyUsed+=amount;if(monthlyLimit!==null)monthlyUsed+=amount;}
  }
  const nextDaily=dailyUsed+BigInt(reservation),nextMonthly=monthlyUsed+BigInt(reservation);
  if(dailyLimit!==null && nextDaily>BigInt(dailyLimit))throw new Error("DAILY_BUDGET_LIMIT");
  if(monthlyLimit!==null && nextMonthly>BigInt(monthlyLimit))throw new Error("MONTHLY_BUDGET_LIMIT");
}

/** Test-only; verify must derive access type and subject from server authentication. */
export async function executeAccessCountedMock(input: Input, verify: () => Promise<Access>, provider: () => Promise<ProviderResult>, options: Options = {}) {
  if (process.env.NODE_ENV !== "test") throw new Error("MOCK_EXECUTION_DISABLED");
  const { state, duplicate } = await executeAccessCounted(input, verify, provider, options);
  return { state, duplicate };
}

/** Shared request ledger. The server caller authorizes the provider before dispatch. */
export async function executeAccessCounted(input: Input, verify: () => Promise<Access>, provider: () => Promise<ProviderResult>, options: Options = {}) {
  if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(input.requestId) || !/^[A-Za-z0-9_.:-]{1,160}$/.test(input.modelId) || !["ORDER", "TRANSLATION", "ADMIN_DESCRIPTION_GENERATION", "ADMIN_TRANSLATION"].includes(input.purpose)) throw new Error("INVALID_REQUEST");
  const access = await verify();
  if (!access || !["TABLE", "EXTERNAL", "STAFF", "ADMIN"].includes(access.type) || !Number.isSafeInteger(access.subjectId) || access.subjectId <= 0) throw new Error("ACCESS_UNCONFIRMED");
  const binding = dispatchByteBinding(input);
  if (options.stableFingerprint !== undefined && !/^[a-f0-9]{64}$/.test(options.stableFingerprint)) throw new Error("INVALID_REQUEST");
  const fingerprint = options.stableFingerprint ?? createHash("sha256").update(JSON.stringify([binding.fingerprint, access.type, access.subjectId])).digest("hex");
  const providerKind = process.env.NODE_ENV !== "test" && options.providerKind === "REAL" ? "REAL" : "MOCK";
  let duplicate: string | null = null;
  for (let attempt = 0; ; attempt++) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      if (options.recheck) await options.recheck(connection);
      let reservedCost:string|null=null;
      const control=input.costControl;
      if(control&&!control.prepaid&&(control.dailyBudgetUsd!==null||control.monthlyBudgetUsd!==null)){
        reservedCost=maxRequestCostNanoUsd({inputUsd:control.inputUsd,cachedInputUsd:control.cachedInputUsd,cacheStatus:control.cacheStatus,
          outputUsd:control.outputUsd,inputTokens:input.inputBytes,outputTokens:input.outputTokenBound});
        if(reservedCost===null)throw new Error("COST_UNCONFIRMED");
        await assertConfiguredCostBudget(connection,input,reservedCost);
      }
      try {
        await connection.execute(`INSERT INTO ai_usage_requests (request_id,idempotency_hash,subject_hash,fingerprint,model_id,purpose,price_version,state,created_at,access_type,provider_kind,reserved_cost_nano_usd) VALUES (?,?,?,?,?,?,?,'DISPATCHING',UTC_TIMESTAMP(6),?,?,?)`,
          [input.requestId, binding.idempotencyHash, binding.subjectHash, fingerprint, input.modelId, input.purpose, input.priceVersion, access.type, providerKind,reservedCost]);
      } catch (error) {
        if ((error as { code?: string }).code !== "ER_DUP_ENTRY") throw error;
        const [rows] = await connection.execute<RowDataPacket[]>("SELECT request_id,idempotency_hash,subject_hash,fingerprint,state FROM ai_usage_requests WHERE request_id=? OR idempotency_hash=? FOR UPDATE", [input.requestId, binding.idempotencyHash]);
        if (rows.length !== 1 || rows[0].request_id !== input.requestId || rows[0].idempotency_hash !== binding.idempotencyHash || rows[0].subject_hash !== binding.subjectHash || rows[0].fingerprint !== fingerprint) throw new Error("REQUEST_CONFLICT");
        duplicate = String(rows[0].state); await connection.rollback(); break;
      }
      const [rows] = await connection.query<RowDataPacket[]>("SELECT revision,table_limit,table_unlimited,external_limit,external_unlimited,staff_unlimited,staff_daily_limit FROM ai_assistant_policy WHERE policy_id=1 LOCK IN SHARE MODE");
      const row = rows[0];
      const revision = row ? Number(row.revision) : 0;
      if (!Number.isSafeInteger(revision) || revision < 0) throw new Error("AI_POLICY_CORRUPT");
      if (options.expectedPolicyRevision !== undefined && (!Number.isSafeInteger(options.expectedPolicyRevision) || options.expectedPolicyRevision !== revision)) throw new Error("AI_POLICY_CHANGED");
      const flags = row ? [row.table_unlimited, row.external_unlimited, row.staff_unlimited].map(Number) : [1, 1, 1];
      if (!flags.every(flag => flag === 0 || flag === 1)) throw new Error("AI_POLICY_CORRUPT");
      const unlimited = access.type === "TABLE" ? flags[0] === 1 : access.type === "EXTERNAL" ? flags[1] === 1 : flags[2] === 1;
      const rawLimit = access.type === "TABLE" ? row?.table_limit ?? DEFAULT_ASSISTANT_POLICY.tableLimit : access.type === "EXTERNAL" ? row?.external_limit ?? DEFAULT_ASSISTANT_POLICY.externalLimit : row?.staff_daily_limit ?? DEFAULT_ASSISTANT_POLICY.staffDailyLimit;
      const limit = Number(rawLimit);
      if (access.type !== "ADMIN" && (!Number.isSafeInteger(limit) || limit < 0 || limit > 2147483647)) throw new Error("AI_POLICY_CORRUPT");
      if (access.type !== "ADMIN") {
        const day = async () => options.day ? options.day() : String((await connection.query<RowDataPacket[]>("SELECT DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(6),INTERVAL 9 HOUR),'%Y-%m-%d') day_key"))[0][0]?.day_key);
        const period = access.type === "STAFF" ? await day() : "lifetime";
        if (access.type === "STAFF" && !/^\d{4}-\d{2}-\d{2}$/.test(period)) throw new Error("INVALID_DAY");
        await connection.execute("INSERT INTO ai_access_question_counts (access_type,subject_id,period_key,call_count) VALUES (?,?,?,0) ON DUPLICATE KEY UPDATE call_count=call_count", [access.type, access.subjectId, period]);
        const [counts] = await connection.execute<RowDataPacket[]>("SELECT call_count FROM ai_access_question_counts WHERE access_type=? AND subject_id=? AND period_key=? FOR UPDATE", [access.type, access.subjectId, period]);
        const used = Number(counts[0].call_count);
        if (!Number.isSafeInteger(used) || used < 0 || used >= 4294967295) throw new Error("QUESTION_COUNT_OVERFLOW");
        if (!unlimited && used >= limit) throw new Error("ACCESS_QUESTION_LIMIT");
        await connection.execute("UPDATE ai_access_question_counts SET call_count=call_count+1 WHERE access_type=? AND subject_id=? AND period_key=?", [access.type, access.subjectId, period]);
        if (options.afterCounters) await options.afterCounters(connection);
        if (access.type === "STAFF" && await day() !== period) throw new Error("QUESTION_DAY_CHANGED");
      }
      await connection.commit(); break;
    } catch (error) {
      await connection.rollback();
      if (attempt < 2 && error instanceof Error && (error.message === "QUESTION_DAY_CHANGED" || ["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes((error as Error & { code?: string }).code ?? ""))) continue;
      throw error;
    } finally { connection.release(); }
  }
  if (duplicate !== null) return { state: duplicate, duplicate: true, response: null };
  let response: ProviderResult;
  try { response = await provider(); } catch {
    await pool.execute("UPDATE ai_usage_requests SET state='UNKNOWN',completed_at=UTC_TIMESTAMP(6) WHERE request_id=? AND state='DISPATCHING'", [input.requestId]);
    return { state: "UNKNOWN", duplicate: false, response: null };
  }
  const u = response.usage, valid = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 4294967295;
  const usage = u && valid(u.inputTokens) && valid(u.cachedInputTokens) && valid(u.outputTokens) && (u.reasoningTokens === null || valid(u.reasoningTokens)) && u.cachedInputTokens <= u.inputTokens && (u.reasoningTokens === null || u.reasoningTokens <= u.outputTokens) ? u : null;
  const state = response.uncertain ? "UNKNOWN" : response.success ? "SUCCEEDED" : "FAILED";
  const rates=input.costControl??{prepaid:true,dailyBudgetUsd:null,monthlyBudgetUsd:null,inputUsd:null,cachedInputUsd:null,cacheStatus:null,outputUsd:null};
  const actual=costNano(usage,input.priceVersion,rates);
  const finish = async (connection: Pick<PoolConnection, "execute">) => {
    const keepReserve=state==="UNKNOWN"&&actual===null;
    const [result] = await connection.execute<ResultSetHeader>("UPDATE ai_usage_requests SET state=?,usage_confirmed=?,input_tokens=?,cached_input_tokens=?,output_tokens=?,reasoning_tokens=?,actual_cost_nano_usd=?,reserved_cost_nano_usd=IF(?,reserved_cost_nano_usd,NULL),completed_at=UTC_TIMESTAMP(6) WHERE request_id=? AND state='DISPATCHING'", [state, usage ? 1 : 0, usage?.inputTokens ?? null, usage?.cachedInputTokens ?? null, usage?.outputTokens ?? null, usage?.reasoningTokens ?? null,actual,keepReserve?1:0,input.requestId]);
    if (result.affectedRows !== 1) throw new Error("USAGE_STATE_CONFLICT");
  };
  if (state === "SUCCEEDED" && options.afterSuccess) {
    const connection = await pool.getConnection();
    try { await connection.beginTransaction(); await finish(connection); await options.afterSuccess(connection, response); await connection.commit(); }
    catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  } else await finish(pool);
  return { state, duplicate: false, response: { ...response, usage } };
}
