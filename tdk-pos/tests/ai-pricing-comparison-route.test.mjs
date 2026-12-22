import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import test from "node:test";
import ts from "typescript";
const code=ts.transpileModule(readFileSync(new URL("../src/app/api/admin/ai/pricing/route.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function setup({denied=null,same=true,failPrice=false,failModels=false,lockAvailable=true,saveFailure=false}={}){
  let requests=0;
  const mocks={"@/lib/admin-auth":{requireOwnerSecurityAccess:async()=>denied,getCurrentAdminStaff:async()=>({staffId:1})},
    "@/lib/host-access":{hasVerifiedExternalHttpsIngress:()=>true,hasVerifiedLocalDevelopmentIngress:()=>false},"@/lib/kds-device":{isSameOriginRequest:()=>same},
    "@/lib/openai-standard-pricing":{OPENAI_STANDARD_PRICING_URL:"https://official.test/prices",parseOpenAiStandardPricing:()=>[{modelId:"a"}]},
    "@/lib/openai-text-catalog":{OPENAI_TEXT_CATALOG_URL:"https://official.test/models",parseOpenAiTextCatalog:()=>[{modelId:"a"}]},
    "@/lib/ai-official-lookup-cache":{getOfficialLookupCache:async()=>({prices:null,models:null,attempt:null}),saveOfficialLookupCache:async value=>{if(saveFailure)throw new Error("DB_FAIL");return {...value,attempt:{...value.attempt,reviewStatus:value.models&&value.prices?"OK":"NOT_CHECKED",flagged:value.models&&value.prices?1:0}};}},
    "@/db":{pool:{getConnection:async()=>({query:async sql=>[[{acquired:sql.includes("GET_LOCK") && lockAvailable?1:0}]],release:()=>{}})}}};
  const fetch=async url=>{requests++;if(url.endsWith("prices")&&failPrice||url.endsWith("models")&&failModels)throw new Error("secret remote detail");return new Response("ok",{headers:{"content-type":"text/markdown"}});};
  const exports={};runInNewContext(code,{exports,require:name=>mocks[name],Response,URL,AbortController,setTimeout,clearTimeout,fetch,Date,Promise});
  const req=()=>new Request("https://example.test/api/admin/ai/pricing",{method:"POST",headers:{origin:"https://example.test"}});
  return {api:exports,req,get requests(){return requests;}};
}
test("lookup requires owner and same-origin access",async()=>{
  const denied=setup({denied:Response.json({success:false},{status:403})});assert.equal((await denied.api.POST(denied.req())).status,403);assert.equal(denied.requests,0);
  assert.equal((await denied.api.GET()).status,403);assert.equal(denied.requests,0);
  const cross=setup({same:false});assert.equal((await cross.api.POST(cross.req())).status,403);assert.equal(cross.requests,0);
});
test("partial official lookup is explicit and does not expose errors",async()=>{
  const f=setup({failPrice:true});const response=await f.api.POST(f.req()), data=await response.json();
  assert.equal(response.status,200);assert.equal(data.priceStatus,"FAILED");assert.equal(data.modelStatus,"OK");assert.equal(data.prices,null);assert.ok(data.models.checkedAt);assert.ok(!JSON.stringify(data).includes("secret"));
  const both=setup({failPrice:true,failModels:true});const failed=await (await both.api.POST(both.req())).json();assert.equal(failed.priceStatus,"FAILED");assert.equal(failed.modelStatus,"FAILED");
  const ok=setup();const result=await (await ok.api.POST(ok.req())).json();assert.equal(result.reviews.status,"OK");assert.equal(result.reviews.flagged,1);
});
test("reading saved data never calls external sources and a busy or failed save is explicit",async()=>{
  const f=setup();assert.equal((await f.api.GET()).status,200);assert.equal(f.requests,0);
  const busy=setup({lockAvailable:false});assert.equal((await busy.api.POST(busy.req())).status,409);assert.equal(busy.requests,0);
  const failure=setup({saveFailure:true});assert.equal((await failure.api.POST(failure.req())).status,503);
});
