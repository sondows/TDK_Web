import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { openAiCostsPath, parseOpenAiCostsPage } from "../src/lib/openai-costs-model.ts";
const code=ts.transpileModule(readFileSync(new URL("../src/lib/openai-costs-credentials.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function fixture(env) { const exports={}; const modules={"server-only":{},"drizzle-orm":{},"@/db":{},"@/db/schema":{},"@/lib/openai-key-crypto":{},"@/lib/openai-costs-model":{openAiCostsPath,parseOpenAiCostsPage}}; runInNewContext(code,{exports,require:name=>modules[name],process:{env:{NODE_ENV:env}},Error});return exports; }
test("mock Costs HTTP checks project, period and currency with no network",async()=>{
  let calls=0; const value=await fixture("test").queryCostsMock({key:"synthetic",projectId:"proj_test",start:100,end:200},async(path,auth)=>{ calls++;assert.match(path,/organization\/costs/);assert.equal(auth,"Bearer synthetic");return Response.json({object:"page",has_more:false,next_page:null,data:[{object:"bucket",start_time:100,end_time:200,results:[{project_id:"proj_test",amount:{value:0.25,currency:"usd"}}]}]});});
  assert.equal(value,"250000000");assert.equal(calls,1);
});
test("mock failures fail closed and production transport cannot run",async()=>{
  const input={key:"synthetic",projectId:"proj_test",start:100,end:200};
  await assert.rejects(fixture("test").queryCostsMock(input,async()=>new Response("",{status:403})),/COSTS_QUERY_FAILED/);
  await assert.rejects(fixture("production").queryCostsMock(input,async()=>{throw Error("not called");}),/COSTS_TRANSPORT_DISABLED/);
});
