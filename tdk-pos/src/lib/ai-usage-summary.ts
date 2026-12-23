import "server-only";
import type { RowDataPacket } from "mysql2";
import { pool } from "@/db";
import { seoulBudgetDay, seoulBudgetPeriod } from "@/lib/ai-cost-reservation-model";
import { calculateUsageGroupCostNumerator } from "@/lib/ai-usage-cost-group";
import type { AiUsagePeriod, AiUsageSummary } from "@/lib/ai-usage-summary-model";

type UsageGroup = RowDataPacket & {
  today: number; provider_kind: "REAL" | "MOCK" | null; access_type: string | null;
  usage_confirmed: number; calls: string; input_tokens: string; cached_tokens: string;
  output_tokens: string; reasoning_tokens: string; reasoning_calls: string;
  actual_cost_nano_usd:string|null;
  input_usd: string | null; cached_input_usd: string | null; output_usd: string | null;
  price_verified: number;
};

const utc = (iso: string) => iso.replace("T", " ").replace("Z", "");
const zero = BigInt(0);

function summarize(period: string, groups: UsageGroup[]): AiUsagePeriod {
  const access = { TABLE: zero, EXTERNAL: zero, STAFF: zero, ADMIN: zero, UNKNOWN: zero };
  let calls = zero, input = zero, cached = zero, output = zero, reasoning = zero, reasoningCalls = zero;
  let unknownUsage = zero, unknownPrice = zero, unknownOrigin = zero, cost = zero;
  for (const row of groups) {
    const count = BigInt(row.calls);
    if (row.provider_kind === "MOCK") continue;
    if (row.provider_kind !== "REAL") { unknownOrigin += count; continue; }
    calls += count;
    const type = row.access_type;
    if (type === "TABLE" || type === "EXTERNAL" || type === "STAFF" || type === "ADMIN") access[type] += count;
    else access.UNKNOWN += count;
    if (Number(row.usage_confirmed) !== 1) { unknownUsage += count; continue; }
    input += BigInt(row.input_tokens);
    cached += BigInt(row.cached_tokens);
    output += BigInt(row.output_tokens);
    reasoning += BigInt(row.reasoning_tokens);
    reasoningCalls += BigInt(row.reasoning_calls);
    if(row.actual_cost_nano_usd!==null){
      if(!/^(0|[1-9]\d{0,29})$/.test(row.actual_cost_nano_usd)){unknownPrice+=count;continue;}
      cost+=BigInt(row.actual_cost_nano_usd)*BigInt(1000000);continue;
    }
    const amount = calculateUsageGroupCostNumerator({
      inputTokens: row.input_tokens, cachedInputTokens: row.cached_tokens, outputTokens: row.output_tokens,
      inputUsd: row.input_usd, cachedInputUsd: row.cached_input_usd, outputUsd: row.output_usd,
      chargesVerified: Number(row.price_verified) === 1,
    });
    if (amount === null) unknownPrice += count;
    else cost += amount;
  }
  return {
    period, calls: calls.toString(), access: Object.fromEntries(Object.entries(access).map(([key, count]) => [key, count.toString()])) as AiUsagePeriod["access"],
    inputTokens: input.toString(), cachedInputTokens: cached.toString(), outputTokens: output.toString(),
    reasoningTokens: reasoning.toString(), reasoningReportedCalls: reasoningCalls.toString(),
    unknownUsage: unknownUsage.toString(), unknownPrice: unknownPrice.toString(), unknownOrigin: unknownOrigin.toString(), costNumerator: cost.toString(),
  };
}

/** The period index bounds the only usage scan; group by immutable price version
 * before joining prices. A zero-cache group can still be priced without a cache rate.
 */
export async function getAiUsageSummary(now = new Date()): Promise<AiUsageSummary> {
  const day = seoulBudgetDay(now), month = seoulBudgetPeriod(now);
  const [groups] = await pool.execute<UsageGroup[]>(`
      SELECT g.*, p.input_usd, p.cached_input_usd, p.output_usd,
      CASE WHEN p.approval_status IN ('APPROVED','RETIRED') AND p.approved_at IS NOT NULL
        AND p.bounded_rates_verified=1 AND p.currency='USD' AND p.unit_tokens=1000000 AND p.service_tier='default'
        AND p.cache_status IN ('PRICED','UNSUPPORTED') AND p.cache_write_30m_usd IS NULL
        AND (g.has_cache=0 OR p.cache_status='PRICED')
        THEN 1 ELSE 0 END AS price_verified
    FROM (
      SELECT created_at>=? AS today, provider_kind, access_type, model_id, price_version, usage_confirmed,
        CASE WHEN actual_cost_nano_usd IS NULL THEN 0 ELSE 1 END AS has_actual_cost,
        CAST(SUM(actual_cost_nano_usd) AS CHAR) AS actual_cost_nano_usd,
        CASE WHEN cached_input_tokens>0 THEN 1 ELSE 0 END AS has_cache,
        CAST(COUNT(*) AS CHAR) AS calls,
        CAST(COALESCE(SUM(input_tokens),0) AS CHAR) AS input_tokens,
        CAST(COALESCE(SUM(cached_input_tokens),0) AS CHAR) AS cached_tokens,
        CAST(COALESCE(SUM(output_tokens),0) AS CHAR) AS output_tokens,
        CAST(COALESCE(SUM(reasoning_tokens),0) AS CHAR) AS reasoning_tokens,
        CAST(COUNT(reasoning_tokens) AS CHAR) AS reasoning_calls
      FROM ai_usage_requests
      WHERE created_at>=? AND created_at<=? AND (provider_kind IS NULL OR provider_kind='REAL')
      GROUP BY today, provider_kind, access_type, model_id, price_version, usage_confirmed, has_cache, has_actual_cost
    ) g LEFT JOIN ai_model_prices p ON p.model_id=g.model_id AND p.price_version=g.price_version
  `, [utc(day.startsAtUtc), utc(month.startsAtUtc), utc(now.toISOString())]);
  // Legacy reservation execution was mock-only and older rows have no reliable
  // actual-provider marker or UTC timestamp provenance. Preserve them and report
  // unmatched attempted calls without adding them to confirmed usage.
  const [legacy] = await pool.query<RowDataPacket[]>(`
    SELECT CAST(COUNT(*) AS CHAR) AS calls
    FROM ai_cost_reservations r LEFT JOIN ai_dispatch_requests d ON d.request_id=r.request_id
    WHERE (r.transport_state<>'NOT_SENT' OR d.state IN ('DISPATCHING','RESPONSE_RECEIVED','SETTLED','UNKNOWN'))
      AND NOT EXISTS (SELECT 1 FROM ai_usage_requests u WHERE u.request_id=r.request_id)
      AND NOT EXISTS (SELECT 1 FROM ai_usage_requests u WHERE u.idempotency_hash=d.idempotency_hash)
  `);
  return {
    today: summarize(day.periodKey, groups.filter(group => Number(group.today) === 1)),
    month: summarize(month.periodKey, groups),
    checkedAt: now.toISOString(), legacyUnverified: String(legacy[0].calls),
  };
}
