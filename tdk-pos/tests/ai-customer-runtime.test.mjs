import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const code = ts.transpileModule(readFileSync(new URL("../src/lib/ai-settings.ts", import.meta.url), "utf8"), { compilerOptions:{ module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022 } }).outputText;
function fixture({ dbName="TDK_POS", mode="production", testEnabled=false, api=true, enabled=true, model="model", allowed=true, tier="default" } = {}) {
  const exports = {};
  const settings = { orderEnabled:enabled, orderModel:model };
  const modules = {
    "server-only":{}, "drizzle-orm":{ inArray:()=>null, eq:()=>null },
    "@/db":{ db:{ select:()=>({from:()=>({leftJoin:()=>({where:async()=>[]})})}), transaction:fn=>fn({}) } },
    "@/db/schema":{systemSettings:{},staff:{}},
    "@/lib/ai-settings-model":{AI_DEFAULTS:settings, AI_SETTING_KEYS:[], validStoredAiSettings:()=>true},
    "@/lib/openai-api-settings":{getEnabledOpenAiModelContext:async()=>api?{keyGeneration:7}:null},
    "@/lib/ai-model-management":{getManagedCallPolicyInTransaction:async()=>({allowed,serviceTier:tier})},
    "@/lib/admin-ai-settings-model":{}, "@/lib/ai-reasoning-effort":{},
  };
  runInNewContext(code,{exports,require:name=>modules[name],process:{env:{DB_NAME:dbName,NODE_ENV:mode,AI_ASSISTANT_PAID_CUSTOMER_TEST_ENABLED:String(testEnabled)}},Map,JSON,Number,Object,Boolean});
  return exports.getAiRuntimeSettings();
}
test("production availability requires key, enabled customer model, approved Standard policy", async()=>{
  assert.equal((await fixture()).orderAvailable,true);
  for (const value of [{api:false},{enabled:false},{model:null},{allowed:false},{tier:"batch"}]) assert.equal((await fixture(value)).orderAvailable,false);
  assert.equal((await fixture()).budgetEnforcementReady,false);
});
test("TEST still requires its explicit development flag and does not use production availability", async()=>{
  assert.equal((await fixture({dbName:"TDK_POS_TEST",mode:"development",testEnabled:true})).customerPaidTestEnabled,true);
  assert.equal((await fixture({dbName:"TDK_POS_TEST",mode:"development"})).orderAvailable,false);
  assert.equal((await fixture({testEnabled:true})).customerPaidTestEnabled,false);
});
