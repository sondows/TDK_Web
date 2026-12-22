import { parseModelUsd } from "@/lib/ai-model-policy";

/** USD nanodollars: round the combined worst-case cost up, never down. */
export function maximumCostNanoUsd(input: { priceVersion: number; inputUsd: string; outputUsd: string; inputTokenBound: number; outputTokenBound: number; boundedChargesVerified: boolean }): string {
  const inputRate = parseModelUsd(input.inputUsd), outputRate = parseModelUsd(input.outputUsd);
  const validTokens = (value: number) => Number.isSafeInteger(value) && value > 0 && value <= 4294967295;
  if (!Number.isSafeInteger(input.priceVersion) || input.priceVersion <= 0 || inputRate === null || outputRate === null ||
      !validTokens(input.inputTokenBound) || !validTokens(input.outputTokenBound) || input.inputTokenBound + input.outputTokenBound >= 272000 ||
      input.boundedChargesVerified !== true) throw new Error("UNBOUNDED_COST");
  // No assumed cache discount. The output bound must include billed reasoning tokens.
  const numerator = inputRate * BigInt(input.inputTokenBound) + outputRate * BigInt(input.outputTokenBound);
  const cost = (numerator + BigInt(999999)) / BigInt(1000000);
  if (cost >= BigInt(10) ** BigInt(30)) throw new Error("COST_OVERFLOW");
  return cost.toString();
}

export function seoulBudgetPeriod(now: Date): { periodKey: string; startsAtUtc: string; endsAtUtc: string } {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new Error("INVALID_DATE");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit" }).formatToParts(now);
  const year = Number(parts.find(part => part.type === "year")?.value), month = Number(parts.find(part => part.type === "month")?.value);
  if (!Number.isInteger(year) || year < 1970 || year > 9998 || !Number.isInteger(month) || month < 1 || month > 12) throw new Error("INVALID_PERIOD");
  const periodKey = `${year}-${String(month).padStart(2, "0")}`;
  const nextYear = month === 12 ? year + 1 : year, nextMonth = month === 12 ? 1 : month + 1;
  const boundary = (y: number, m: number) => {
    const utcMidnight = Date.UTC(y, m - 1, 1);
    let candidate = utcMidnight;
    const offsetFormat = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", timeZoneName: "shortOffset" });
    for (let iteration = 0; iteration < 3; iteration++) {
      const name = offsetFormat.formatToParts(new Date(candidate)).find(part => part.type === "timeZoneName")?.value;
      const match = name?.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
      if (!match && name !== "GMT") throw new Error("TIMEZONE_OFFSET_UNAVAILABLE");
      const offset = match ? (match[1] === "+" ? 1 : -1) * (Number(match[2]) * 60 + Number(match[3] ?? 0)) : 0;
      const next = utcMidnight - offset * 60000;
      if (candidate === next) return new Date(next).toISOString();
      candidate = next;
    }
    throw new Error("TIMEZONE_BOUNDARY_AMBIGUOUS");
  };
  return { periodKey, startsAtUtc: boundary(year, month), endsAtUtc: boundary(nextYear, nextMonth) };
}

/** Calendar-day boundaries are calculated on the server, independent of host timezone. */
export function seoulBudgetDay(now: Date): { periodKey: string; startsAtUtc: string; endsAtUtc: string } {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new Error("INVALID_DATE");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone:"Asia/Seoul", year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(now);
  const year = Number(parts.find(p=>p.type==="year")?.value), month = Number(parts.find(p=>p.type==="month")?.value), day = Number(parts.find(p=>p.type==="day")?.value);
  if (!Number.isInteger(year) || year < 1970 || year > 9998 || month < 1 || month > 12 || day < 1 || day > 31) throw new Error("INVALID_PERIOD");
  const boundary = (target: Date) => {
    const utc = target.getTime();
    let candidate = utc;
    const formatter = new Intl.DateTimeFormat("en-US", { timeZone:"Asia/Seoul", timeZoneName:"shortOffset" });
    for (let i=0;i<3;i++) {
      const name=formatter.formatToParts(new Date(candidate)).find(p=>p.type==="timeZoneName")?.value;
      const match=name?.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
      if (!match && name!=="GMT") throw new Error("TIMEZONE_OFFSET_UNAVAILABLE");
      const offset=match ? (match[1]==="+"?1:-1)*(Number(match[2])*60+Number(match[3]??0)) : 0;
      const next=utc-offset*60000;
      if (candidate===next) return new Date(next).toISOString();
      candidate=next;
    }
    throw new Error("TIMEZONE_BOUNDARY_AMBIGUOUS");
  };
  const start = new Date(Date.UTC(year,month-1,day)), end = new Date(Date.UTC(year,month-1,day+1));
  return { periodKey:`${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`, startsAtUtc:boundary(start), endsAtUtc:boundary(end) };
}

/** Null means the newly introduced daily budget has not been configured. */
export function checkDailyBudgetReservation(budget: string | null, spent: string, reserved: string, requested: string): "OK" | "LIMIT" | "UNCONFIRMED" {
  const parse = (value: string) => /^(?:0|[1-9]\d{0,29})$/.test(value) ? BigInt(value) : null;
  const s=parse(spent), r=parse(reserved), c=parse(requested), b=budget===null ? null : parse(budget);
  if (s===null || r===null || c===null || (budget!==null && b===null)) return "UNCONFIRMED";
  if (budget===null) return "OK";
  return b===BigInt(0) || s+r+c>b! ? "LIMIT" : "OK";
}

export type BudgetTotals = { budgetNanoUsd: string | null; requestCapNanoUsd: string | null; spentNanoUsd: string; reservedNanoUsd: string };
export function checkBudgetReservation(total: BudgetTotals, area: BudgetTotals, requested: string): "OK" | "UNCONFIGURED" | "LIMIT" {
  const parse = (value: string | null) => typeof value === "string" && /^(?:0|[1-9]\d{0,29})$/.test(value) ? BigInt(value) : null;
  const cost = parse(requested), gb = parse(total.budgetNanoUsd), ab = parse(area.budgetNanoUsd), gc = parse(total.requestCapNanoUsd), ac = parse(area.requestCapNanoUsd);
  const gs = parse(total.spentNanoUsd), as = parse(area.spentNanoUsd), gr = parse(total.reservedNanoUsd), ar = parse(area.reservedNanoUsd);
  if ([cost, gb, ab, gc, ac, gs, as, gr, ar].some(value => value === null)) return "UNCONFIGURED";
  if (gb === BigInt(0) || ab === BigInt(0) || gc === BigInt(0) || ac === BigInt(0) || cost! > gc! || cost! > ac! || gs! + gr! + cost! > gb! || as! + ar! + cost! > ab!) return "LIMIT";
  return "OK";
}
