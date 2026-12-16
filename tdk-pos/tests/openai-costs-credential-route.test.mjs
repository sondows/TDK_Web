import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
const code=ts.transpileModule(readFileSync(new URL("../src/app/api/admin/ai/costs/credential/route.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function fixture({owner=true,secure=true}={}) { const exports={}, state={writes:0};const modules={
  "@/lib/admin-auth":{requireOwnerSecurityAccess:async()=>owner?null:Response.json({success:false},{status:403}),getCurrentAdminStaff:async()=>({staffId:1})},
  "@/lib/host-access":{hasVerifiedExternalHttpsIngress:()=>secure,hasVerifiedLocalDevelopmentIngress:()=>false},
  "@/lib/kds-device":{isSameOriginRequest:()=>secure},
  "@/lib/openai-costs-credentials":{getCostsCredentialState:async()=>({configured:false,projectId:null,revision:0}),saveCostsCredential:async()=>{state.writes++;}},
};runInNewContext(code,{exports,require:name=>modules[name],Response,URL,Error});return {...exports,state}; }
test("credential API denies non-owner and insecure writes",async()=>{
  const request=()=>new Request("https://example.test/api",{method:"PUT",headers:{origin:"https://example.test","content-type":"application/json"},body:"{}"});
  const denied=fixture({owner:false});assert.equal((await denied.GET()).status,403);assert.equal((await denied.PUT(request())).status,403);assert.equal(denied.state.writes,0);
  const unsafe=fixture({secure:false});assert.equal((await unsafe.PUT(request())).status,403);assert.equal(unsafe.state.writes,0);
  const allowed=fixture();assert.equal((await allowed.PUT(request())).status,200);assert.equal(allowed.state.writes,1);
});
