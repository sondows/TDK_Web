import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {runInNewContext} from "node:vm";
import ts from "typescript";
const source=readFileSync(new URL("../src/app/api/admin/ai/knowledge/board/route.ts",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function fixture(staff,sameOrigin=true){const calls=[],exports={};class KnowledgeConflict extends Error{}class KnowledgeNotFound extends Error{}class KnowledgeValidationError extends Error{}const mocks={"@/lib/admin-auth":{getCurrentAdminStaff:async()=>staff},"@/lib/host-access":{hasVerifiedExternalHttpsIngress:()=>true,hasVerifiedLocalDevelopmentIngress:()=>false},"@/lib/kds-device":{isSameOriginRequest:()=>sameOrigin},"@/lib/ai-knowledge":{KnowledgeConflict,KnowledgeNotFound,KnowledgeValidationError},"@/lib/ai-knowledge-board":{listKnowledgeBoard:async()=>({entries:[],categories:[]}),saveBoardEntry:async(...args)=>{calls.push(args);return {entryId:1};},saveBoardCategory:async(...args)=>{calls.push(args);return {categoryId:1};}}};runInNewContext(code,{exports,require:name=>mocks[name],Response,URL,Error});return {api:exports,calls};}
const request=()=>new Request("https://example.test",{method:"POST",headers:{origin:"https://example.test"},body:JSON.stringify({action:"entry",value:{},id:null,revision:null,staffId:999})});
test("requires ADM authentication and same-origin secure ingress",async()=>{const no=fixture(null);assert.equal((await no.api.GET()).status,401);assert.equal((await no.api.POST(request())).status,401);const denied=fixture({staffId:12},false);assert.equal((await denied.api.POST(request())).status,403);assert.equal(denied.calls.length,0);});
test("uses authenticated staff rather than caller-provided identity",async()=>{const h=fixture({staffId:12});assert.equal((await h.api.POST(request())).status,200);assert.equal(h.calls[0][3],12);});
