import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const code=ts.transpileModule(readFileSync(new URL("../src/app/api/admin/localization/route.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function fixture({logged=true,secure=true}={}) {
  const calls=[],exports={};class Conflict extends Error{};
  const modules={"drizzle-orm":{},"@/db":{},"@/db/schema":{},
    "@/lib/admin-auth":{getCurrentAdminStaff:async()=>logged?{staffId:7}:null},
    "@/lib/host-access":{hasVerifiedExternalHttpsIngress:()=>secure,hasVerifiedLocalDevelopmentIngress:()=>false},
    "@/lib/kds-device":{isSameOriginRequest:()=>secure},
    "@/lib/menu-localization-model":{MENU_TRANSLATION_LOCALES:["en","ja","zh-CN","zh-TW"]},
    "@/lib/ai-knowledge-localization-model":{},
    "@/lib/menu-localization":{MenuLocalizationConflict:Conflict,saveLocalizedField:async x=>calls.push(x),saveLocalizedFields:async x=>calls.push(x),saveMenuLocalizedFields:async(...x)=>calls.push(x),saveMenuLocalizationSource:async(...x)=>calls.push(x)},
    "@/lib/ai-knowledge-localization":{KnowledgeLocalizationConflict:Conflict,saveKnowledgeTranslation:async x=>calls.push(x),saveKnowledgeForeignSource:async(...x)=>calls.push(x)},
  };
  runInNewContext(code,{exports,require:name=>modules[name],Response,URL,Error,Number,Object});return {...exports,calls};
}
const request=body=>new Request("https://example.test/api",{method:"POST",headers:{origin:"https://example.test","content-type":"application/json"},body:JSON.stringify(body)});
const data={action:"translation",target:{kind:"MENU",id:12,field:"name"},locale:"en",text:"Hello",sourceHash:"a".repeat(64),expectedText:null};
test("manual translation requires admin and same-origin security",async()=>{
  const denied=fixture({logged:false});assert.equal((await denied.POST(request(data))).status,401);assert.equal(denied.calls.length,0);
  const unsafe=fixture({secure:false});assert.equal((await unsafe.POST(request(data))).status,403);assert.equal(unsafe.calls.length,0);
  const allowed=fixture();assert.equal((await allowed.POST(request(data))).status,200);assert.equal(allowed.calls[0].staffId,7);assert.equal(allowed.calls[0].manuallyEdited,true);assert.equal(allowed.calls[0].expectedText,null);
});
test("invalid target and unsupported locale do not write",async()=>{
  const f=fixture();assert.equal((await f.POST(request({...data,locale:"fr"}))).status,400);assert.equal((await f.POST(request({...data,target:{kind:"MENU",id:12,field:"unsafe"}}))).status,400);assert.equal(f.calls.length,0);
});
test("an ADM user can update the separate foreign Korean source without writing menu operations",async()=>{
  const f=fixture(),target={kind:"MENU",id:12,field:"detail"};
  assert.equal((await f.POST(request({action:"source",target,text:"설명",revision:3}))).status,200);
  assert.deepEqual(Array.from(f.calls[0]),[12,"설명",3,7]);
});
test("bulk menu import uses the authorized target-scoped batch service and rejects non-menu targets",async()=>{
  const batch={action:"menu-translation-import",target:data.target,translations:["en","ja","zh-CN","zh-TW"].map(locale=>({locale,text:"Text",sourceHash:data.sourceHash,expectedText:null}))};
  const denied=fixture({logged:false});assert.equal((await denied.POST(request(batch))).status,401);assert.equal(denied.calls.length,0);
  const unsafe=fixture({secure:false});assert.equal((await unsafe.POST(request(batch))).status,403);assert.equal(unsafe.calls.length,0);
  const allowed=fixture();assert.equal((await allowed.POST(request(batch))).status,200);assert.equal(allowed.calls[0][2],7);assert.equal(allowed.calls.length,1);
  assert.equal((await allowed.POST(request({...batch,target:{kind:"CATEGORY",id:12,field:"name"}}))).status,400);assert.equal(allowed.calls.length,1);
});
test("option translation batch is authenticated, same-origin, and group or option scoped",async()=>{
  const batch={action:"option-translation-batch",target:{kind:"GROUP",id:8,field:"name"},locale:"en",translations:[{target:{kind:"GROUP",id:8,field:"name"},text:"Add-ons",sourceHash:data.sourceHash,expectedText:"Add-ons"},{target:{kind:"OPTION",id:9,field:"description"},text:"Mild choice",sourceHash:data.sourceHash,expectedText:"Mild choice"}]};
  const denied=fixture({logged:false});assert.equal((await denied.POST(request(batch))).status,401);assert.equal(denied.calls.length,0);
  const unsafe=fixture({secure:false});assert.equal((await unsafe.POST(request(batch))).status,403);assert.equal(unsafe.calls.length,0);
  const allowed=fixture();assert.equal((await allowed.POST(request(batch))).status,200);assert.equal(allowed.calls.length,1);assert.equal(allowed.calls[0].length,2);assert.equal(allowed.calls[0][1].staffId,7);
  assert.equal((await allowed.POST(request({...batch,translations:[{...batch.translations[0],target:{kind:"MENU",id:12,field:"name"}}]}))).status,400);assert.equal(allowed.calls.length,1);
});
