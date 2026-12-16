import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { getCostsCredentialState, queryCostsMock, readCostsCredentialForFuture, readCostsMeta } from "@/lib/openai-costs-credentials";
import { seoulBudgetPeriod } from "@/lib/ai-cost-reservation-model";

const key = "api_openai_costs_v1_result", metaKey = "api_openai_costs_v1_meta";
type Snapshot = { projectHash:string; period:string; amount:string|null; checkedAt:string|null; status:"PENDING"|"SUCCESS"|"FAILED"; attempt:string };
const digest = (projectId:string) => createHash("sha256").update(projectId).digest("hex");
function decode(value:string|undefined):Snapshot|null {
  if (!value) return null;
  try { const x = JSON.parse(value) as Snapshot;
    if (!/^[0-9a-f]{64}$/.test(x.projectHash) || !/^\d{4}-\d{2}$/.test(x.period) || !(x.amount === null || /^(0|[1-9]\d{0,29})$/.test(x.amount)) || !(x.checkedAt === null || Number.isFinite(Date.parse(x.checkedAt))) || !["PENDING","SUCCESS","FAILED"].includes(x.status) || !/^[0-9a-f-]{36}$/.test(x.attempt) || ((x.amount === null) !== (x.checkedAt === null))) return null;
    return x;
  } catch { return null; }
}
export async function getOpenAiCostsResult() {
  const period = seoulBudgetPeriod(new Date()).periodKey;
  const rows = await db.select().from(systemSettings).where(inArray(systemSettings.settingKey,[metaKey,key]));
  const state=readCostsMeta(rows.find(row=>row.settingKey===metaKey)?.settingValue);
  if (!state.parts || !state.projectId) return { status:"UNCONFIGURED" as const, amount:null, checkedAt:null };
  const result = decode(rows.find(row=>row.settingKey===key)?.settingValue);
  if (!result || result.projectHash !== digest(state.projectId) || result.period !== period) return { status:"NOT_QUERIED" as const, amount:null, checkedAt:null };
  return { status:result.status, amount:result.amount, checkedAt:result.checkedAt };
}
type Transport = (path:string,authorization:string)=>Promise<Response>;
/** This entry point is restricted to isolated synthetic fixtures. */
export async function refreshOpenAiCostsMock(transport:Transport, actor:number) {
  if (process.env.NODE_ENV !== "test") throw new Error("COSTS_TRANSPORT_DISABLED");
  const credential = await readCostsCredentialForFuture();
  const state = await getCostsCredentialState();
  if (!credential || !state.projectId || credential.projectId !== "proj_synthetic" || !credential.key.startsWith("sk-admin-synthetic-")) throw new Error("COSTS_TEST_CREDENTIAL_REQUIRED");
  const period = seoulBudgetPeriod(new Date()), start = Math.floor(Date.parse(period.startsAtUtc)/1000), end = Math.floor(Date.now()/1000), attempt=randomUUID(), projectHash=digest(credential.projectId);
  await db.transaction(async tx => {
    const [meta] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey,metaKey)).for("update");
    const current = JSON.parse(meta?.settingValue ?? "null");
    if (!current || current.revision !== state.revision || current.projectId !== credential.projectId) throw new Error("COSTS_CONFIG_CHANGED");
    await tx.insert(systemSettings).values({settingKey:key,settingValue:"{}"}).onDuplicateKeyUpdate({set:{settingValue:sql`${systemSettings.settingValue}`}});
    const [row] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey,key)).for("update");
    const old=decode(row.settingValue), keep=old?.projectHash === projectHash && old.period === period.periodKey ? old : null;
    const next:Snapshot={projectHash,period:period.periodKey,amount:keep?.amount ?? null,checkedAt:keep?.checkedAt ?? null,status:"PENDING",attempt};
    await tx.update(systemSettings).set({settingValue:JSON.stringify(next),updatedByStaffId:actor,updatedAt:new Date()}).where(eq(systemSettings.settingKey,key));
  });
  let amount:string|null=null;
  try { amount=await queryCostsMock({key:credential.key,projectId:credential.projectId,start,end},transport); } catch { /* preserve latest successful result */ }
  await db.transaction(async tx => {
    const [meta] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey,metaKey)).for("update");
    const current=JSON.parse(meta?.settingValue ?? "null"); if (!current || current.revision !== state.revision || current.projectId !== credential.projectId) throw new Error("COSTS_CONFIG_CHANGED");
    const [row] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey,key)).for("update");
    const previous=decode(row?.settingValue); if (!previous || previous.attempt !== attempt) throw new Error("COSTS_REFRESH_SUPERSEDED");
    const next:Snapshot={...previous,status:amount === null ? "FAILED" : "SUCCESS",amount:amount ?? previous.amount,checkedAt:amount === null ? previous.checkedAt : new Date().toISOString()};
    await tx.update(systemSettings).set({settingValue:JSON.stringify(next),updatedByStaffId:actor,updatedAt:new Date()}).where(eq(systemSettings.settingKey,key));
  });
  return getOpenAiCostsResult();
}
