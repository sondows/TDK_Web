import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {runInNewContext} from "node:vm";
import ts from "typescript";
const code=ts.transpileModule(readFileSync(new URL("../src/app/api/admin/ai/costs/route.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function fixture({denied=null,same=true}={}){
  const calls=[];
  const mocks={"@/lib/admin-auth":{requireOwnerSecurityAccess:async()=>denied,getCurrentAdminStaff:async()=>({staffId:12})},
    "@/lib/ai-usage-summary":{getAiUsageSummary:async()=>{calls.push(["usage"]);return {today:{calls:"0"},month:{calls:"0"}};}},
    "@/lib/ai-cost-dashboard":{getAiCostDashboard:async()=>({daily:{status:"OK",enforcement:"NOT_CONFIGURED"},areas:[]}),saveAiMonthlyBudgets:async(...a)=>calls.push(["monthly",...a])},
    "@/lib/ai-daily-cost":{saveAiDailyBudget:async(...a)=>calls.push(["daily",...a])},
    "@/lib/host-access":{hasVerifiedExternalHttpsIngress:()=>true,hasVerifiedLocalDevelopmentIngress:()=>false},
    "@/lib/kds-device":{isSameOriginRequest:()=>same},"@/lib/openai-costs-refresh":{getOpenAiCostsResult:async()=>({}),refreshOpenAiCostsMock:async()=>({})}};
  const exports={};runInNewContext(code,{exports,require:n=>mocks[n],Response,URL,Number,process:{env:{NODE_ENV:"test"}}});
  return {api:exports,calls,request:body=>new Request("https://example.test/api/admin/ai/costs",{method:"PUT",headers:{origin:"https://example.test","content-type":"application/json"},body:JSON.stringify(body)})};
}
test("daily budget API requires owner and same origin, and rejects mixed changes",async()=>{
  const a=fixture({denied:Response.json({success:false},{status:403})});assert.equal((await a.api.PUT(a.request({daily:{budget:"1",revision:0}}))).status,403);assert.equal(a.calls.length,0);
  const b=fixture({same:false});assert.equal((await b.api.PUT(b.request({daily:{budget:"1",revision:0}}))).status,403);assert.equal(b.calls.length,0);
  const c=fixture();assert.equal((await c.api.PUT(c.request({daily:{budget:"1",revision:0},changes:[]}))).status,400);assert.equal(c.calls.length,0);
  assert.equal((await c.api.PUT(c.request({daily:{budget:"1000000000",revision:0}}))).status,200);assert.equal(c.calls[0][0],"daily");assert.equal(c.calls[0][2],12);
  const d=await c.api.GET();assert.equal((await d.json()).daily.enforcement,"NOT_CONFIGURED");
});
test("usage view requires an owner and calls only the independent usage reader",async()=>{
  const request=new Request("https://example.test/api/admin/ai/costs?view=usage");
  const denied=fixture({denied:Response.json({success:false},{status:403})});
  assert.equal((await denied.api.GET(request)).status,403);assert.equal(denied.calls.length,0);
  const allowed=fixture(),response=await allowed.api.GET(request);
  assert.equal(response.status,200);assert.equal((await response.json()).today.calls,"0");
  assert.deepEqual(allowed.calls,[["usage"]]);
});
