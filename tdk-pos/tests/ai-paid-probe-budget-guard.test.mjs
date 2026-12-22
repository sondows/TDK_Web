import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

test("paid owner probe fails closed before acquiring credentials or calling a provider", async () => {
  const source=readFileSync(new URL("../src/lib/openai-connection-test.ts", import.meta.url),"utf8");
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  let calls=0;
  const fail=()=>{calls++;throw new Error("unexpected call");};
  class OpenAiSettingsError extends Error {}
  const mocks={"server-only":{},"@/db":{pool:{getConnection:fail},db:{transaction:fail}},
    "@/lib/openai-api-settings":{OpenAiSettingsError,getOwnerProbeCredential:fail,reserveOpenAiProbeAttempt:fail,saveOpenAiProbeResult:fail},
    "@/lib/openai-provider":{OpenAiFailure:class extends Error {},requestModelsForOwnerProbe:fail,requestOpenAiModelTest:fail},
    "@/lib/ai-settings":{getAiSettings:fail},"@/lib/ai-model-management":{listManagedModels:fail,getManagedCallPolicyInTransaction:fail},
    "@/lib/ai-reasoning-effort":{modelSupportsReasoningEffort:fail},
    "@/lib/ai-assistant-call-mock":{isOwnerModelTestEnabled:()=>false,executeSelectedModelTest:fail}};
  const exports={};
  runInNewContext(code,{exports,require:name=>mocks[name],Error,Number,Date});
  await assert.rejects(exports.runOwnerOpenAiSelectedModelTest(),/승인되지 않았습니다/);
  assert.equal(calls,0);
});

test("paid owner gate is confined to the TEST DB and real server modes; customer/staff remain unavailable", async () => {
  const source=readFileSync(new URL("../src/lib/ai-assistant-call-mock.ts",import.meta.url),"utf8");
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const fixture=env=>{
    let dbCalls=0;
    class OpenAiSettingsError extends Error {}
    const mocks={
      "@/db":{db:{transaction:async()=>{dbCalls++;throw Error("IDENTITY_CHECK_REACHED");}}},
      "@/lib/ai-settings":{getAiRuntimeSettings:async()=>({orderAvailable:false,translationAvailable:false,budgetEnforcementReady:false})},
      "@/lib/openai-api-settings":{OpenAiSettingsError},
      "@/lib/host-access":{hasVerifiedExternalHttpsIngress:headers=>headers.get("origin")?.startsWith("https:")===true,hasVerifiedLocalDevelopmentIngress:()=>true},
      "@/lib/kds-device":{isSameOriginRequest:()=>true},
    };
    const exports={};
    runInNewContext(code,{exports,require:name=>mocks[name]??{},process:{env},URL,Error,Number});
    return {api:exports,dbCalls:()=>dbCalls};
  };
  const request=new Request("https://example.test/api/admin/ai/settings/test",{method:"POST",headers:{origin:"https://example.test"}});
  const input={question:"test",language:"ko",idempotencyKey:"synthetic-key-123456"};
  for(const env of [
    {DB_NAME:"TDK_POS",NODE_ENV:"production",AI_ASSISTANT_PAID_TEST_ENABLED:"true"},
    {DB_NAME:"TDK_POS_TEST",NODE_ENV:"test",AI_ASSISTANT_PAID_TEST_ENABLED:"true"},
    {DB_NAME:"TDK_POS_TEST",NODE_ENV:"development"},
    {DB_NAME:"TDK_POS_TEST",NODE_ENV:"development",AI_ASSISTANT_PAID_TEST_ENABLED:"false"},
    {NODE_ENV:"development",AI_ASSISTANT_PAID_TEST_ENABLED:"true"},
  ]){
    const f=fixture(env);
    assert.equal(f.api.isOwnerModelTestEnabled(),false);
    await assert.rejects(f.api.executeSelectedModelTest(request,input.question,input.idempotencyKey),/승인되지 않았습니다/);
    assert.equal(f.dbCalls(),0);
  }
  for(const mode of ["development","production"]){
    const f=fixture({DB_NAME:"TDK_POS_TEST",NODE_ENV:mode,AI_ASSISTANT_PAID_TEST_ENABLED:"true"});
    assert.equal(f.api.isOwnerModelTestEnabled(),true);
    const localHttp=new Request("http://localhost:3000/api/admin/ai/settings/test",{method:"POST",headers:{origin:"http://localhost:3000"}});
    assert.throws(()=>f.api.executeSelectedModelTest(localHttp,input.question,input.idempotencyKey),/ORIGIN_UNTRUSTED/);
    await assert.rejects(f.api.executeCustomerAssistant(request,input),/AI_PURPOSE_DISABLED/);
    for(const program of ["POS","HOS"]) await assert.rejects(f.api.executeStaffAssistant(program,request,input),/AI_PURPOSE_DISABLED/);
    assert.equal(f.dbCalls(),0);
    await assert.rejects(f.api.executeSelectedModelTest(request,input.question,input.idempotencyKey),/IDENTITY_CHECK_REACHED/);
    assert.equal(f.dbCalls(),1);
  }
});
