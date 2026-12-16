import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import test from "node:test";
import ts from "typescript";

function load(path) {
  const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};runInNewContext(code,{exports,require:name=>{if(name!=="next/navigation")throw Error(name);return {notFound:()=>{throw Error("NOT_FOUND");},redirect:url=>{throw Error(`REDIRECT:${url}`);}};},Error});return exports.default;
}
test("legacy AI localization pages redirect to Korean-only guidance",async()=>{
  const page=load("../src/app/admin/(protected)/localization/[section]/page.tsx");
  for(const section of ["store","guide","faq"]) await assert.rejects(page({params:Promise.resolve({section})}),new RegExp(`REDIRECT:/tdkadm/store-guide/${section}`));
  await assert.rejects(page({params:Promise.resolve({section:"menu"})}),/REDIRECT:\/tdkadm\/information\/menu/);
  await assert.rejects(page({params:Promise.resolve({section:"unknown"})}),/NOT_FOUND/);
});
test("legacy integrated guidance pages redirect to the Korean-only page",async()=>{
  const page=load("../src/app/admin/(protected)/information/[section]/page.tsx");
  for(const section of ["store","guide","faq"]) await assert.rejects(page({params:Promise.resolve({section})}),new RegExp(`REDIRECT:/tdkadm/store-guide/${section}`));
});
