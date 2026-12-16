import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
const code=ts.transpileModule(readFileSync(new URL("../src/app/api/admin/ai/costs/route.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function fixture({owner=true,secure=true,env="test"}={}) { const exports={}, calls={refresh:0}; const modules={
  "@/lib/admin-auth":{requireOwnerSecurityAccess:async()=>owner?null:Response.json({success:false},{status:403}),getCurrentAdminStaff:async()=>({staffId:1})},
  "@/lib/ai-cost-dashboard":{getAiCostDashboard:async()=>({period:"2026-12",areas:[]})},
  "@/lib/host-access":{hasVerifiedExternalHttpsIngress:()=>secure,hasVerifiedLocalDevelopmentIngress:()=>false},
  "@/lib/kds-device":{isSameOriginRequest:()=>secure},
  "@/lib/openai-costs-refresh":{getOpenAiCostsResult:async()=>({status:"NOT_QUERIED",amount:null,checkedAt:null}),refreshOpenAiCostsMock:async()=>{calls.refresh++;return {status:"SUCCESS",amount:"250000000",checkedAt:"2026-12-01T00:00:00Z"};}},
};runInNewContext(code,{exports,require:name=>modules[name],Response,URL,Error,process:{env:{NODE_ENV:env}},__costsTestTransport:async()=>new Response()});return {...exports,calls}; }
const request=()=>new Request("https://example.test/api",{method:"POST",headers:{origin:"https://example.test"}});
test("only authenticated owner in test can invoke mocked refresh",async()=>{
  const denied=fixture({owner:false});assert.equal((await denied.POST(request())).status,403);assert.equal(denied.calls.refresh,0);
  const unsafe=fixture({secure:false});assert.equal((await unsafe.POST(request())).status,403);assert.equal(unsafe.calls.refresh,0);
  const production=fixture({env:"production"});assert.equal((await production.POST(request())).status,503);assert.equal(production.calls.refresh,0);
  const allowed=fixture();const response=await allowed.POST(request());assert.equal(response.status,200);assert.equal((await response.json()).openAi.amount,"250000000");assert.equal(allowed.calls.refresh,1);
});
