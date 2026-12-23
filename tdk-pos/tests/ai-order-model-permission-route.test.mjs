import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const code=ts.transpileModule(readFileSync(new URL("../src/app/api/admin/ai/settings/route.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function fixture({denied=null,sameOrigin=true}={}) {
  const calls=[];class Conflict extends Error {} class Validation extends Error {}
  const mocks={
    "@/lib/ai-assistant-call-mock":{isOwnerModelTestEnabled:()=>false},
    "@/lib/admin-auth":{requireOwnerSecurityAccess:async()=>denied,getCurrentAdminStaff:async()=>({staffId:12})},
    "@/lib/host-access":{hasVerifiedExternalHttpsIngress:()=>true,hasVerifiedLocalDevelopmentIngress:()=>false},
    "@/lib/kds-device":{isSameOriginRequest:()=>sameOrigin},
    "@/lib/ai-settings-model":{validStoredAiSettings:()=>true},
    "@/lib/ai-settings":{AiSettingsConflict:Conflict,AiSettingsValidationError:Validation,saveAiSettings:async(...args)=>calls.push(args),getAiSettings:async()=>({}),getAiRuntimeSettings:async()=>({settings:{orderEnabled:true,tableEnabled:true,orderModel:"synthetic"},apiReady:false,orderAvailable:false,translationAvailable:false,budgetEnforcementReady:false,policyReasons:["API_ACCESS_UNCONFIRMED","PRICE_UNCONFIRMED"]})},
    "@/lib/openai-api-settings":{getOpenAiModelCatalog:async()=>({}),getOpenAiAdminState:async()=>({enabled:true,configured:true,masterKeyConfigured:true})},"@/lib/qr-title-settings":{getQrHistoryAiDisplay:async()=>true,getQrOrderAiDisplay:async()=>true},"@/lib/qr-home-ai-visibility":{shouldShowQrHomeAiAssistant:(display,available)=>display&&available,shouldShowQrCustomerAiAssistant:(display,enabled,type,available)=>display&&enabled&&type&&available},"@/lib/ai-model-management":{listCurrentDiscoveredModelIds:async()=>[],listManagedModels:async()=>({models:[{modelId:"synthetic",displayName:"Synthetic",currentPriceVersion:71,priceApprovalStatus:"REAPPROVAL_REQUIRED",prices:[{priceVersion:71,approvalStatus:"APPROVED",effectiveUntil:null,effectiveFrom:new Date("2026-01-01Z"),inputUsd:"0.1",outputUsd:"0.5"}],orderPolicyReasons:[],translationPolicyReasons:[]}]})},"@/lib/admin-ai-boundary":{getAdminAiSettings:async()=>({})},"@/lib/ai-reasoning-effort":{reasoningEffortsForModel:()=>[]},
  };
  const exports={};runInNewContext(code,{exports,require:name=>mocks[name],Response,URL,Number});
  const req=body=>new Request("https://example.test/api/admin/ai/settings",{method:"PUT",headers:{origin:"https://example.test","content-type":"application/json"},body:JSON.stringify(body)});
  return {api:exports,req,calls};
}
test("explicit model permission requires owner, same origin and a boolean confirmation",async()=>{
  const denied=fixture({denied:Response.json({success:false},{status:403})});
  assert.equal((await denied.api.PUT(denied.req({settings:{},revision:0,confirmOrderModel:true}))).status,403);assert.equal(denied.calls.length,0);
  const cross=fixture({sameOrigin:false});assert.equal((await cross.api.PUT(cross.req({settings:{},revision:0,confirmOrderModel:true}))).status,403);assert.equal(cross.calls.length,0);
  const f=fixture();assert.equal((await f.api.PUT(f.req({settings:{},revision:0,confirmOrderModel:"true"}))).status,400);assert.equal(f.calls.length,0);
  assert.equal((await f.api.PUT(f.req({settings:{},revision:0,confirmTranslationModel:"true"}))).status,400);assert.equal(f.calls.length,0);
  assert.equal((await f.api.PUT(f.req({settings:{},revision:0,confirmOrderModel:true}))).status,200);assert.equal(f.calls[0][4],true);
  assert.equal((await f.api.PUT(f.req({settings:{},revision:0}))).status,200);assert.equal(f.calls[1][4],false);
  assert.equal((await f.api.PUT(f.req({settings:{},revision:0,confirmTranslationModel:true}))).status,200);assert.equal(f.calls[2][5],true);
});
test("GET reports stored approved version separately from reapproval and runtime availability",async()=>{
  const denied=fixture({denied:Response.json({success:false},{status:403})});
  assert.equal((await denied.api.GET()).status,403);
  const f=fixture(),response=await f.api.GET(),result=await response.json();
  assert.equal(response.status,200);assert.equal(result.orderAvailable,false);assert.equal(result.budgetEnforcementReady,false);
  assert.equal(result.paidModelTestEnabled,false);
  assert.equal(result.modelOptions[0].priceRecordApproved,true);assert.equal(result.modelOptions[0].priceApproved,false);
  assert.equal(result.modelOptions[0].priceApprovalStatus,"REAPPROVAL_REQUIRED");
  assert.equal(result.customerStatus.qrHomeVisible,false);assert.equal(result.customerStatus.qrOrderVisible,false);
  assert.deepEqual(result.customerStatus.policyReasons,["API_ACCESS_UNCONFIRMED","PRICE_UNCONFIRMED"]);
});
