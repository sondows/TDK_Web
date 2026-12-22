import "server-only";
import { and, eq, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiCostReservations, aiDispatchRequests, auditLogs, systemSettings } from "@/db/schema";
import { seoulBudgetDay, seoulBudgetPeriod } from "@/lib/ai-cost-reservation-model";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const key = "ai_daily_budget_v1";
const provenanceKey = "ai_daily_budget_verified_origin_v1";
const initial = { revision:0, budget:null as string | null };
const amount = (v:unknown): v is string => typeof v === "string" && /^(0|[1-9]\d{0,29})$/.test(v);
function decode(raw:string | undefined) {
  if (raw === undefined) return initial;
  try {
    const v:unknown = JSON.parse(raw);
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
    const data=v as Record<string,unknown>;
    if (Object.keys(data).sort().join(",")!=="budget,revision" || !Number.isSafeInteger(data.revision) || Number(data.revision)<0 || !(data.budget===null || amount(data.budget))) throw new Error();
    return {revision:Number(data.revision),budget:data.budget as string|null};
  } catch { throw new Error("DAILY_BUDGET_CORRUPT"); }
}

/** Owner and origin checks belong to the route; audit and setting commit atomically. */
export async function saveAiDailyBudget(input:{budget:string|null;revision:number}, actor:number) {
  if (!input || !(input.budget===null || amount(input.budget)) || !Number.isSafeInteger(input.revision) || input.revision<0 || !Number.isSafeInteger(actor) || actor<1) throw new Error("INVALID_BUDGET");
  await db.transaction(async tx=>{
    await tx.insert(systemSettings).values({settingKey:key,settingValue:JSON.stringify(initial)})
      .onDuplicateKeyUpdate({set:{settingValue:sql`${systemSettings.settingValue}`}});
    const [row]=await tx.select().from(systemSettings).where(eq(systemSettings.settingKey,key)).for("update");
    const current=decode(row?.settingValue);
    if(current.revision!==input.revision || !Number.isSafeInteger(current.revision+1)) throw new Error("BUDGET_CONFLICT");
    if(current.budget===input.budget) return;
    await tx.update(systemSettings).set({settingValue:JSON.stringify({budget:input.budget,revision:current.revision+1}),updatedByStaffId:actor,updatedAt:new Date()}).where(eq(systemSettings.settingKey,key));
    await tx.insert(auditLogs).values({staffId:actor,actionType:"AI_DAILY_BUDGET_UPDATE",entityType:"AI_SETTINGS",description:JSON.stringify({setting:key,before:current.budget,after:input.budget,unit:"NANO_USD"})});
  });
}

/** The caller must hold the current month's GLOBAL budget lock first. */
export async function getAiDailyBudgetForUpdate(tx:Tx) {
  const [row]=await tx.select({value:systemSettings.settingValue}).from(systemSettings).where(eq(systemSettings.settingKey,key)).for("update");
  return decode(row?.value);
}

async function dailyOriginState(tx:Tx, period:string, offset:number, forUpdate:boolean) {
  const query=tx.select({value:systemSettings.settingValue}).from(systemSettings).where(eq(systemSettings.settingKey,provenanceKey));
  const [row]=forUpdate ? await query.for("update") : await query;
  if (row) {
    try {
      const origin=JSON.parse(row.value);
      if (origin?.version===1 && origin.offset===offset && typeof origin.period==="string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(origin.period) && origin.period<=period) return "VERIFIED" as const;
    } catch { /* Untrusted origin must never enable a reservation. */ }
    // A changed or invalid origin can be replaced only at an empty period,
    // after the caller has verified that no earlier reservation remains open.
    const existingQuery=tx.select({id:aiCostReservations.requestId}).from(aiCostReservations).where(eq(aiCostReservations.periodKey,period)).limit(1);
    const [existing]=forUpdate ? await existingQuery.for("update") : await existingQuery;
    if (existing) throw new Error("DAILY_COST_ORIGIN_UNCONFIRMED");
    return "RECOVERABLE" as const;
  }
  const existingQuery=tx.select({id:aiCostReservations.requestId}).from(aiCostReservations).where(eq(aiCostReservations.periodKey,period)).limit(1);
  const [existing]=forUpdate ? await existingQuery.for("update") : await existingQuery;
  if (existing) throw new Error("DAILY_COST_ORIGIN_UNCONFIRMED");
  return "EMPTY" as const;
}

/** Establish a trustworthy origin only before the first reservation of a month. */
export async function ensureAiDailyOriginForUpdate(tx:Tx, period:string, offset:number) {
  const state=await dailyOriginState(tx,period,offset,true);
  if (state === "VERIFIED") return;
  const value=JSON.stringify({version:1,period,offset});
  if (state === "RECOVERABLE") await tx.update(systemSettings).set({settingValue:value,updatedAt:new Date()}).where(eq(systemSettings.settingKey,provenanceKey));
  else await tx.insert(systemSettings).values({settingKey:provenanceKey,settingValue:value});
}

/** A call made while daily checks are disabled makes the prior origin unprovable. */
export async function invalidateAiDailyOriginForUpdate(tx:Tx) {
  const [row]=await tx.select({value:systemSettings.settingValue}).from(systemSettings).where(eq(systemSettings.settingKey,provenanceKey)).for("update");
  if (row && row.value!=="UNVERIFIED") await tx.update(systemSettings).set({settingValue:"UNVERIFIED",updatedAt:new Date()}).where(eq(systemSettings.settingKey,provenanceKey));
}

function localWall(instant:string, offset:number) {
  return new Date(Date.parse(instant)+offset*60000).toISOString().slice(0,19).replace("T"," ");
}

/** Open older reservations stay attributed to their original period and block new daily-limited calls. */
async function assertNoPriorOpenReservations(tx:Tx, month:string, dayStart:string, offset:number, forUpdate:boolean) {
  const query=tx.select({id:aiCostReservations.requestId}).from(aiCostReservations).where(and(
    eq(aiCostReservations.status,"RESERVED"),or(ne(aiCostReservations.periodKey,month),sql`${aiCostReservations.createdAt} < ${localWall(dayStart,offset)}`))).limit(1);
  const [open]=forUpdate ? await query.for("update") : await query;
  if(open) throw new Error("PRIOR_PERIOD_RESERVATION_UNSETTLED");
}

/** A prior month's open cost must be resolved before any new monthly reservation. */
export async function assertNoOtherMonthOpenReservationsForUpdate(tx:Tx, month:string) {
  const [open]=await tx.select({id:aiCostReservations.requestId}).from(aiCostReservations)
    .where(and(eq(aiCostReservations.status,"RESERVED"),ne(aiCostReservations.periodKey,month))).limit(1).for("update");
  if(open) throw new Error("PRIOR_PERIOD_RESERVATION_UNSETTLED");
}

/** DATETIME is written using the DB session clock, not an absolute UTC instant. */
async function dbClockOffset(tx:Tx):Promise<number> {
  const [rows]=await tx.execute(sql`SELECT @@session.time_zone AS zone, @@system_time_zone AS systemZone, TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), NOW()) AS offsetMinutes`);
  const row=(rows as unknown as Array<{zone:string;systemZone:string;offsetMinutes:number|string}>)[0];
  const offset=Number(row?.offsetMinutes), zone=String(row?.zone??""), system=String(row?.systemZone??"").toUpperCase();
  if (offset===540 && (zone==="+09:00" || zone==="Asia/Seoul" || zone==="SYSTEM" && (system==="KST" || system==="Asia/Seoul".toUpperCase()))) return offset;
  if (offset===0 && (["+00:00","UTC","Etc/UTC"].includes(zone) || zone==="SYSTEM" && ["UTC","GMT"].includes(system))) return offset;
  throw new Error("DAILY_BUDGET_TIMEZONE_UNCONFIRMED");
}

/** Totals use reservation creation day; uncertain amounts are a subset of reserved. */
export async function getAiDailyCostInTransaction(tx:Tx, now=new Date(), forUpdate=false) {
  const day=seoulBudgetDay(now), month=seoulBudgetPeriod(now).periodKey;
  const setting=forUpdate ? await getAiDailyBudgetForUpdate(tx) : decode((await tx.select({value:systemSettings.settingValue}).from(systemSettings).where(eq(systemSettings.settingKey,key)))[0]?.value);
  const offset=await dbClockOffset(tx);
  if (setting.budget!==null) {
    await assertNoPriorOpenReservations(tx,month,day.startsAtUtc,offset,forUpdate);
    await dailyOriginState(tx,month,offset,forUpdate);
  }
  const query=tx.select({status:aiCostReservations.status,transport:aiCostReservations.transportState,max:aiCostReservations.maxNanoUsd,
    state:aiDispatchRequests.state,actual:aiDispatchRequests.actualNanoUsd}).from(aiCostReservations)
    .leftJoin(aiDispatchRequests,eq(aiDispatchRequests.requestId,aiCostReservations.requestId))
    .where(and(eq(aiCostReservations.periodKey,month),sql`${aiCostReservations.createdAt} >= ${localWall(day.startsAtUtc,offset)}`,sql`${aiCostReservations.createdAt} < ${localWall(day.endsAtUtc,offset)}`));
  const rows=forUpdate ? await query.for("update") : await query;
  let spent=BigInt(0),reserved=BigInt(0),uncertain=BigInt(0);
  for(const row of rows) {
    if(row.status==="RELEASED") continue;
    if(row.status==="SETTLED") {
      if(row.state!=="SETTLED" || !amount(row.actual)) throw new Error("DAILY_COST_UNCONFIRMED");
      spent+=BigInt(row.actual);
    } else if(row.status==="RESERVED") {
      if(!amount(row.max)) throw new Error("DAILY_COST_UNCONFIRMED");
      const n=BigInt(row.max); reserved+=n;
      if(row.transport!=="NOT_SENT" || row.state!==null && row.state!=="RESERVED") uncertain+=n;
    } else throw new Error("DAILY_COST_UNCONFIRMED");
  }
  const used=spent+reserved, limit=setting.budget===null?null:BigInt(setting.budget);
  return {periodKey:day.periodKey,startsAtUtc:day.startsAtUtc,endsAtUtc:day.endsAtUtc,budget:setting.budget,revision:setting.revision,
    spent:spent.toString(),reserved:reserved.toString(),uncertain:uncertain.toString(),used:used.toString(),
    remaining:limit===null?null:(limit>used?limit-used:BigInt(0)).toString(),overLimit:limit!==null && used>limit,
    databaseOffsetMinutes:offset, enforcement:limit===null ? "NOT_CONFIGURED" as const : "RESERVATION_ENFORCED" as const,
    limitState:limit===null ? "UNSET" as const : used>=limit ? "REACHED" as const : "AVAILABLE" as const, attribution:"RESERVATION_START" as const};
}
