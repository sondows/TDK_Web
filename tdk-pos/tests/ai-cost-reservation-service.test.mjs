import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { classifyAiCallPurpose } from "../src/lib/ai-call-purpose.ts";
import { checkBudgetReservation, checkDailyBudgetReservation, maximumCostNanoUsd, seoulBudgetDay } from "../src/lib/ai-cost-reservation-model.ts";
import { parseModelUsd } from "../src/lib/ai-model-policy.ts";
import { maximumApprovedCacheCost, parseCacheWriteUsd } from "../src/lib/ai-admin-cache-cost.ts";
import { ADMIN_AI_INPUT_TOKEN_LIMIT, ADMIN_AI_OUTPUT_TOKEN_LIMIT } from "../src/lib/admin-ai-settings-model.ts";

const code = ts.transpileModule(readFileSync(new URL("../src/lib/ai-cost-reservation.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function setup({ missingDispatch = false, periodChanged = false, dayChanged = false, dailyBudget = null, dailyUnavailable = false } = {}) {
  const schema = { aiBudgetPeriods: { periodKey: "periodKey", area: "area" }, aiCostReservations: { periodKey: "periodKey", status: "status", area: "area", maxNanoUsd: "maxNanoUsd", requestId: "requestId" }, aiDispatchRequests: { requestId: "requestId" } };
  let failAreaUpdate = false;
  let budgets = ["GLOBAL", "ADMIN", "CUSTOMER"].map(area => ({ periodKey: "2099-01", area, budgetNanoUsd: "300000", requestCapNanoUsd: "300000", spentNanoUsd: "0", reservedNanoUsd: "0", revision: 0 })), reservations = [];
  const db = { transaction: async fn => {
    const b = structuredClone(budgets), r = structuredClone(reservations);
    const rows = table => table === schema.aiBudgetPeriods ? b : table === schema.aiDispatchRequests ? [] : r;
    const matches = (row, condition) => (condition[0] === "and" ? condition.slice(1) : [condition]).every(([, key, value]) => row[key] === value);
    const tx = {
      select: shape => ({ from: table => ({ where: condition => {
        if (table === schema.aiDispatchRequests && missingDispatch) throw Object.assign(new Error("table missing"), { code: "ER_NO_SUCH_TABLE" });
        const get = () => rows(table).filter(row => matches(row, condition)).map(row => shape?.amount ? { area: row.area, amount: row.maxNanoUsd } : row);
        return { for: async () => get(), then: (resolve, reject) => Promise.resolve(get()).then(resolve, reject) };
      } }) }),
      insert: table => ({ values: async value => { rows(table).push({ ...value, status: "RESERVED", transportState: "NOT_SENT" }); } }),
      update: table => ({ set: value => ({ where: async condition => { const row = rows(table).find(item => matches(item, condition)); if (failAreaUpdate && table === schema.aiBudgetPeriods && row.area !== "GLOBAL") throw new Error("SYNTHETIC_AREA_WRITE_FAILURE"); Object.assign(row, value); } }) }),
    };
    const result = await fn(tx); budgets = b; reservations = r; return result;
  } };
  const context = { modelId: "synthetic", outputTokenBound: 100, keyGeneration: 1, priceVersion: 42, modelRevision: 2, inputUsd: "1", outputUsd: "1" };
  let periodReads = 0, dayReads = 0;
  const mocks = { "server-only": {}, "drizzle-orm": { eq: (key, value) => ["eq", key, value], and: (...parts) => ["and", ...parts] }, "@/db": { db }, "@/db/schema": schema,
    "@/lib/ai-call-purpose": { classifyAiCallPurpose }, "@/lib/ai-cost-reservation-model": { checkBudgetReservation, checkDailyBudgetReservation, maximumCostNanoUsd, seoulBudgetDay:date=>dayChanged && ++dayReads>1 ? {periodKey:"2099-01-02"} : seoulBudgetDay(date) },
    "@/lib/ai-daily-cost": { assertNoOtherMonthOpenReservationsForUpdate:async()=>{}, ensureAiDailyOriginForUpdate:async()=>{}, invalidateAiDailyOriginForUpdate:async()=>{}, getAiDailyBudgetForUpdate:async()=>({budget:dailyBudget}), getAiDailyCostInTransaction:async()=>{if(dailyUnavailable)throw new Error("unavailable");return {budget:dailyBudget,periodKey:seoulBudgetDay(new Date()).periodKey,spent:"0",reserved:"0",databaseOffsetMinutes:540};} },
    "@/lib/ai-cost-reservation-context": { getAdminCostContext: async () => context, getCustomerCostContext: async () => context },
    "@/lib/ai-budget-clock": { currentAiBudgetPeriod: () => periodChanged && ++periodReads > 1 ? "2099-02" : "2099-01" }, "@/lib/ai-model-policy": { parseModelUsd }, "@/lib/ai-admin-cache-cost": { maximumApprovedCacheCost, parseCacheWriteUsd }, "@/lib/admin-ai-settings-model": { ADMIN_AI_INPUT_TOKEN_LIMIT, ADMIN_AI_OUTPUT_TOKEN_LIMIT }, "@/lib/ai-dispatch-fingerprint": {} };
  const exports = {};
  runInNewContext(code, { exports, require: name => mocks[name], Error, Number, BigInt, Date, process: { env: { NODE_ENV: "test" } } });
  return { api: exports, context, budgets: () => budgets, reservations: () => reservations, failAreaUpdate: () => { failAreaUpdate = true; } };
}
const request = { requestId: "11111111-1111-4111-8111-111111111111", purpose: "ORDER", inputTokenBound: 100, actorStaffId: null };
test("a month change while waiting for locks rejects without creating a reservation", async () => {
  const h = setup({periodChanged:true});
  await assert.rejects(h.api.reserveAiCost(request), /BUDGET_PERIOD_CHANGED/);
  assert.equal(h.reservations().length,0);
  assert.ok(h.budgets().every(row=>row.reservedNanoUsd === "0"));
});
test("a day change while waiting for locks rejects without creating a reservation", async () => {
  const h = setup({dayChanged:true});await assert.rejects(h.api.reserveAiCost(request),/BUDGET_PERIOD_CHANGED/);assert.equal(h.reservations().length,0);
});
test("daily limit or unavailable aggregation rejects before reservation", async () => {
  const limited=setup({dailyBudget:"100000"});await assert.rejects(limited.api.reserveAiCost(request),/DAILY_BUDGET_LIMIT/);assert.equal(limited.reservations().length,0);
  const broken=setup({dailyBudget:"300000",dailyUnavailable:true});await assert.rejects(broken.api.reserveAiCost(request),/DAILY_BUDGET_UNAVAILABLE/);assert.equal(broken.reservations().length,0);
});
test("administrator request with unrecordable cache-write price is denied before reservation", async () => {
  const h = setup(); h.context.modelId = "gpt-6-luna";
  await assert.rejects(h.api.reserveAiCost({ ...request, purpose: "ADMIN_TRANSLATION", actorStaffId: 1 }), /CACHE_WRITE_APPROVAL_UNAVAILABLE/);
  assert.equal(h.reservations().length, 0); assert.ok(h.budgets().every(row => row.reservedNanoUsd === "0"));
});
test("mock ledger reserves once, rejects conflicting identifiers and releases once", async () => {
  const h = setup(); const first = await h.api.reserveAiCost(request);
  assert.equal(first.maxNanoUsd, "200000"); assert.equal(first.duplicate, false);
  assert.equal((await h.api.reserveAiCost(request)).duplicate, true);
  await assert.rejects(h.api.reserveAiCost({ ...request, inputTokenBound: 101 }), /REQUEST_ID_CONFLICT/);
  await assert.rejects(h.api.reserveAiCost({ ...request, requestId: "22222222-2222-4222-8222-222222222222" }), /BUDGET_LIMIT/);
  assert.equal(h.reservations().length, 1);
  h.reservations()[0].transportState = "UNKNOWN";
  await assert.rejects(h.api.releaseAiCost(request.requestId), /TRANSPORT_UNCERTAIN/);
  h.reservations()[0].transportState = "NOT_SENT";
  assert.equal((await h.api.releaseAiCost(request.requestId)).duplicate, false);
  assert.equal((await h.api.releaseAiCost(request.requestId)).duplicate, true);
  assert.ok(h.budgets().every(row => row.reservedNanoUsd === "0"));
});
test("mock transaction rolls back a reservation and global update when area update fails", async () => {
  const h = setup(); h.failAreaUpdate();
  await assert.rejects(h.api.reserveAiCost(request), /SYNTHETIC_AREA_WRITE_FAILURE/);
  assert.equal(h.reservations().length, 0);
  assert.ok(h.budgets().every(row => row.reservedNanoUsd === "0" && row.revision === 0));
});
test("legacy release works before dispatch migration is installed", async () => {
  const h = setup({ missingDispatch: true });
  await h.api.reserveAiCost(request);
  assert.equal((await h.api.releaseAiCost(request.requestId)).status, "RELEASED");
  assert.ok(h.budgets().every(row => row.reservedNanoUsd === "0"));
});
