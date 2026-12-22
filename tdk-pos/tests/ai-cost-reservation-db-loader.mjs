import { resolve as baseResolve, load } from "./ai-model-management-test-loader.mjs";
import { readFile } from "node:fs/promises";
import ts from "typescript";
export { load };
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "drizzle-orm" && context.parentURL?.startsWith("data:")) return nextResolve(specifier,{...context,parentURL:import.meta.url});
  if (specifier === "@/lib/ai-cost-reservation-model" && context.parentURL?.endsWith("/ai-cost-reservation.ts") && process.env.AI_DAILY_INTEGRATION === "1") {
    const url=new URL("../src/lib/ai-cost-reservation-model.ts",import.meta.url).href;
    const source=`import * as model from ${JSON.stringify(url)};export const {checkBudgetReservation,checkDailyBudgetReservation,maximumCostNanoUsd}=model;export function seoulBudgetDay(date){const day=model.seoulBudgetDay(date);return globalThis.__costFixture.forceNextDay ? {...day,periodKey:'2099-01-02'} : day}`;
    return {url:`data:text/javascript,${encodeURIComponent(source)}`,shortCircuit:true};
  }
  if (specifier === "@/lib/ai-daily-cost" && context.parentURL?.endsWith("/ai-cost-reservation.ts")) {
    if (process.env.AI_DAILY_INTEGRATION !== "1") {
      const source = "export async function assertNoOtherMonthOpenReservationsForUpdate(){};export async function ensureAiDailyOriginForUpdate(){};export async function invalidateAiDailyOriginForUpdate(){};export async function getAiDailyBudgetForUpdate(){return {budget:null}};export async function getAiDailyCostInTransaction(){throw Error('unexpected daily aggregation')}";
      return {url:`data:text/javascript,${encodeURIComponent(source)}`,shortCircuit:true};
    }
    let source=await readFile(new URL("../src/lib/ai-daily-cost.ts",import.meta.url),"utf8");
    if (!source.includes('const key = "ai_daily_budget_v1";') || !source.includes('const provenanceKey = "ai_daily_budget_verified_origin_v1";') || !source.includes('month=seoulBudgetPeriod(now).periodKey')) throw new Error("DAILY_TEST_SOURCE_CHANGED");
    source=source.replace('const key = "ai_daily_budget_v1";','const key = globalThis.__costFixture.dailyKey;')
      .replace('const provenanceKey = "ai_daily_budget_verified_origin_v1";','const provenanceKey = globalThis.__costFixture.dailyKey + "_origin";')
      .replace('month=seoulBudgetPeriod(now).periodKey','month=globalThis.__costFixture.period');
    const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText + "\nglobalThis.__dailyCostTest={getAiDailyCostInTransaction};";
    return {url:`data:text/javascript,${encodeURIComponent(code)}`,shortCircuit:true};
  }
  if (specifier === "@/db" && (context.parentURL?.endsWith("/ai-cost-reservation.ts") || context.parentURL?.endsWith("/ai-dispatch-claim.ts") || context.parentURL?.endsWith("/ai-cost-settlement.ts") || context.parentURL?.endsWith("/ai-execution-evidence.ts"))) {
    const settlement = context.parentURL.endsWith("/ai-cost-settlement.ts"), evidence = context.parentURL.endsWith("/ai-execution-evidence.ts");
    const source = `export const db={select:(...args)=>globalThis.__costActualDb.select(...args),transaction:async fn=>{const result=await globalThis.__costActualDb.transaction(async tx=>{let updates=0;const wrapped=new Proxy(tx,{get(target,key){if(key==='insert')return table=>({values:async value=>{const result=await target.insert(table).values(value);if(globalThis.__costFixture.fail==='afterInsert')throw new Error('TEST_FAILURE_AFTER_INSERT');return result}});if(key==='update')return table=>({set:value=>({where:async condition=>{if(${evidence}&&globalThis.__costFixture.fail==='evidenceBeforeUpdate')throw new Error('TEST_EVIDENCE_FAILURE');const result=await target.update(table).set(value).where(condition);updates++;if(${settlement}&&(globalThis.__costFixture.fail==='settlementAfterFirstUpdate'&&updates===1||globalThis.__costFixture.fail==='settlementAfter'+updates))throw new Error('TEST_SETTLEMENT_FAILURE');if(globalThis.__costFixture.fail==='afterFirstUpdate'&&updates===1)throw new Error('TEST_FAILURE_AFTER_FIRST_UPDATE');if(globalThis.__costFixture.fail==='afterSecondUpdate'&&updates===2)throw new Error('TEST_FAILURE_AFTER_SECOND_UPDATE');if(globalThis.__costFixture.fail==='afterThirdUpdate'&&updates===3)throw new Error('TEST_FAILURE_AFTER_THIRD_UPDATE');if(globalThis.__costFixture.fail==='afterFourthUpdate'&&updates===4)throw new Error('TEST_FAILURE_AFTER_FOURTH_UPDATE');return result}})});const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value}});return fn(wrapped)});if(globalThis.__costFixture.fail==='afterCommit'||(${settlement}&&globalThis.__costFixture.fail==='settlementAfterCommit'))throw new Error('TEST_FAILURE_AFTER_COMMIT');return result}}`;
    return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
  }
  if (specifier === "@/lib/ai-budget-clock") return { url: "data:text/javascript,export%20function%20currentAiBudgetPeriod()%7Breturn%20globalThis.__costFixture.period%7D", shortCircuit: true };
  if (specifier === "@/lib/ai-cost-reservation-context") {
    const source = "import {sql} from 'drizzle-orm';async function context(tx){if(globalThis.__costFixture.snapshotFirst)await tx.execute(sql.raw('SELECT COUNT(*) FROM ai_budget_periods'));return globalThis.__claimPolicy ? globalThis.__claimPolicy(tx) : globalThis.__costFixture.context};export async function getCustomerCostContext(tx){return context(tx)};export async function getAdminCostContext(tx){return context(tx)}";
    return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
  }
  return baseResolve(specifier, context, nextResolve);
}
