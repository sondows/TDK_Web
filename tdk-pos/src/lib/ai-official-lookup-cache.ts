import "server-only";
import {eq,inArray} from "drizzle-orm";
import {db} from "@/db";
import {systemSettings} from "@/db/schema";
import {OPENAI_STANDARD_PRICING_URL,type OpenAiStandardPrice} from "@/lib/openai-standard-pricing";
import {OPENAI_TEXT_CATALOG_URL,type OpenAiTextModel} from "@/lib/openai-text-catalog";
import {parseModelUsd} from "@/lib/ai-model-policy";
import {flagOfficialPriceChangesInTransaction} from "@/lib/ai-model-management";

type Transaction=Parameters<Parameters<typeof db.transaction>[0]>[0];
export type OfficialResult<T>={data:T;checkedAt:string;source:string};
export type OfficialAttempt={attemptedAt:string;priceStatus:"OK"|"FAILED";modelStatus:"OK"|"FAILED";reviewStatus?:"OK"|"FAILED"|"NOT_CHECKED";flagged?:number};
export type OfficialCache={prices:OfficialResult<OpenAiStandardPrice[]>|null;models:OfficialResult<OpenAiTextModel[]>|null;attempt:OfficialAttempt|null};
const stateKey="ai_official_lookup_v1_state";
const prefix=(kind:"prices"|"models")=>`ai_official_lookup_v1_${kind}`;
const chunkKey=(kind:"prices"|"models",i:number)=>`${prefix(kind)}_${String(i).padStart(3,"0")}`;
const stamp=(v:unknown):v is string=>typeof v==="string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && Number.isFinite(Date.parse(v));
const id=(v:unknown):v is string=>typeof v==="string" && /^gpt-[a-z0-9.-]{1,120}$/.test(v);
function validModels(v:unknown):v is OpenAiTextModel[] {
  if(!Array.isArray(v)||!v.length||v.length>2000)return false;
  return v.every(x=>x&&id(x.modelId)&&typeof x.name==="string"&&x.name.length>0&&x.name.length<=160) && new Set(v.map(x=>x.modelId)).size===v.length;
}
function validPrices(v:unknown):v is OpenAiStandardPrice[] {
  if(!Array.isArray(v)||!v.length||v.length>2000)return false;
  return v.every(x=>x&&id(x.modelId)&&parseModelUsd(x.inputUsd)!==null&&parseModelUsd(x.outputUsd)!==null &&
    (x.cacheStatus==="UNKNOWN"&&x.cachedInputUsd===null || x.cacheStatus==="PRICED"&&parseModelUsd(x.cachedInputUsd)!==null)) && new Set(v.map(x=>x.modelId)).size===v.length;
}
function validResult(kind:"models"|"prices", value:unknown):value is OfficialResult<OpenAiTextModel[]|OpenAiStandardPrice[]> {
  if(!value||typeof value!=="object")return false;
  const v=value as Record<string,unknown>;
  return stamp(v.checkedAt) && v.source===(kind==="models"?OPENAI_TEXT_CATALOG_URL:OPENAI_STANDARD_PRICING_URL) &&
    (kind==="models"?validModels(v.data):validPrices(v.data));
}
async function getRow(tx:Transaction,key:string) {
  const [row]=await tx.select().from(systemSettings).where(eq(systemSettings.settingKey,key)).for("update");return row?.settingValue??null;
}
async function readResult(tx:Transaction,kind:"models"|"prices") {
  const raw=await getRow(tx,`${prefix(kind)}_meta`);if(raw===null)return null;
  let parts:number;try{const data=JSON.parse(raw);parts=data.parts;if(data.version!==1||!Number.isSafeInteger(parts)||parts<1||parts>256)throw new Error();}catch{throw new Error("OFFICIAL_CACHE_INVALID");}
  const keys=Array.from({length:parts},(_,i)=>chunkKey(kind,i));
  const rows=await tx.select().from(systemSettings).where(inArray(systemSettings.settingKey,keys));
  const byKey=new Map(rows.map(row=>[row.settingKey,row.settingValue]));
  if(keys.some(key=>!byKey.has(key)))throw new Error("OFFICIAL_CACHE_INCOMPLETE");
  let result:unknown;try{result=JSON.parse(Buffer.from(keys.map(key=>byKey.get(key)).join(""),"base64").toString("utf8"));}catch{throw new Error("OFFICIAL_CACHE_INVALID");}
  if(!validResult(kind,result))throw new Error("OFFICIAL_CACHE_INVALID");
  return result;
}
async function readCache(tx:Transaction):Promise<OfficialCache> {
  const raw=await getRow(tx,stateKey);let attempt:OfficialAttempt|null=null;
  if(raw!==null){try{const v=JSON.parse(raw);if(!stamp(v.attemptedAt)||!["OK","FAILED"].includes(v.priceStatus)||!["OK","FAILED"].includes(v.modelStatus)||
    (v.reviewStatus!==undefined&&!["OK","FAILED","NOT_CHECKED"].includes(v.reviewStatus)) || (v.flagged!==undefined&&(!Number.isSafeInteger(v.flagged)||v.flagged<0)))throw new Error();attempt=v;}catch{throw new Error("OFFICIAL_CACHE_INVALID");}}
  const models=await readResult(tx,"models"),prices=await readResult(tx,"prices");
  return {models:models as OfficialCache["models"],prices:prices as OfficialCache["prices"],attempt};
}
export async function getOfficialLookupCache():Promise<OfficialCache>{return db.transaction(readCache);}
async function writeResult(tx:Transaction,kind:"models"|"prices",value:OfficialResult<OpenAiTextModel[]|OpenAiStandardPrice[]>,actorId:number) {
  if(!validResult(kind,value))throw new Error("OFFICIAL_CACHE_INVALID");
  const old=await getRow(tx,`${prefix(kind)}_meta`);let oldParts=0;
  if(old!==null){try{const m=JSON.parse(old);if(m.version!==1||!Number.isSafeInteger(m.parts)||m.parts<1||m.parts>256)throw new Error();oldParts=m.parts;}catch{throw new Error("OFFICIAL_CACHE_INVALID");}}
  const encoded=Buffer.from(JSON.stringify(value),"utf8").toString("base64"), chunks=encoded.match(/.{1,240}/g)??[];
  if(!chunks.length||chunks.length>256)throw new Error("OFFICIAL_CACHE_TOO_LARGE");
  for(let i=0;i<chunks.length;i++) await tx.insert(systemSettings).values({settingKey:chunkKey(kind,i),settingValue:chunks[i],updatedByStaffId:actorId})
    .onDuplicateKeyUpdate({set:{settingValue:chunks[i],updatedByStaffId:actorId,updatedAt:new Date()}});
  if(oldParts>chunks.length)await tx.delete(systemSettings).where(inArray(systemSettings.settingKey,Array.from({length:oldParts-chunks.length},(_,i)=>chunkKey(kind,chunks.length+i))));
  const manifest=JSON.stringify({version:1,parts:chunks.length});
  await tx.insert(systemSettings).values({settingKey:`${prefix(kind)}_meta`,settingValue:manifest,updatedByStaffId:actorId})
    .onDuplicateKeyUpdate({set:{settingValue:manifest,updatedByStaffId:actorId,updatedAt:new Date()}});
}
export async function saveOfficialLookupCache(input:OfficialCache,actorId:number):Promise<OfficialCache> {
  if(!input.attempt||!stamp(input.attempt.attemptedAt)||!["OK","FAILED"].includes(input.attempt.priceStatus)||!["OK","FAILED"].includes(input.attempt.modelStatus)||
    (input.attempt.reviewStatus!==undefined&&!["OK","FAILED","NOT_CHECKED"].includes(input.attempt.reviewStatus)) || (input.attempt.flagged!==undefined&&(!Number.isSafeInteger(input.attempt.flagged)||input.attempt.flagged<0)) ||
    (input.attempt.modelStatus==="OK")!==Boolean(input.models)||(input.attempt.priceStatus==="OK")!==Boolean(input.prices))throw new Error("OFFICIAL_CACHE_INVALID");
  return db.transaction(async tx=>{
    await getRow(tx,stateKey);
    if(input.models)await writeResult(tx,"models",input.models,actorId);
    if(input.prices)await writeResult(tx,"prices",input.prices,actorId);
    let reviewStatus:"OK"|"NOT_CHECKED"="NOT_CHECKED", flagged=0;
    if(input.models&&input.prices){const ids=new Set(input.models.data.map(model=>model.modelId));
      flagged=await flagOfficialPriceChangesInTransaction(tx,input.prices.data.filter(price=>ids.has(price.modelId)),actorId);reviewStatus="OK";}
    const state=JSON.stringify({...input.attempt,reviewStatus,flagged});
    await tx.insert(systemSettings).values({settingKey:stateKey,settingValue:state,updatedByStaffId:actorId})
      .onDuplicateKeyUpdate({set:{settingValue:state,updatedByStaffId:actorId,updatedAt:new Date()}});
    return readCache(tx);
  });
}
