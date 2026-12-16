"use client";
import { useEffect, useRef, useState } from "react";
import OriginDescriptionEditor from "@/app/admin/menus/descriptions/OriginDescriptionEditor";
import { decodeQrOriginDocument } from "@/lib/qr-menu-description-model";

export const languageTabs=[{id:"ko",label:"한국어"},{id:"en",label:"영어"},{id:"ja",label:"일본어"},{id:"zh-CN",label:"중국어 간체"},{id:"zh-TW",label:"중국어 번체"}] as const;
export type TranslationLocale=typeof languageTabs[number]["id"];
type Target={kind:"MENU"|"CATEGORY"|"GROUP"|"OPTION"|"ORIGIN"|"KNOWLEDGE";id:number;field:string};
type Row={translatedText:string|null;sourceHash:string|null;state:string;revision?:number};
type Detail={target:Target;korean:string|null;foreign:string|null;translations:Row[]};
const label=(state:string)=>state==="CURRENT"?"":state==="STALE"?"원문 변경":state==="LEGACY_UNVERIFIED"?"기존 번역 확인 필요":"미번역";
export function LanguageTabs({value,onChange,includeForeignSource=false}:{value:TranslationLocale|"foreign-source";onChange:(value:TranslationLocale|"foreign-source")=>void;includeForeignSource?:boolean}) {
  const tabs=includeForeignSource ? [languageTabs[0],{id:"foreign-source" as const,label:"외국인용 원문"},...languageTabs.slice(1)] : languageTabs;
  return <div className="flex flex-wrap gap-2" role="group" aria-label="언어 선택">{tabs.map(tab=><button key={tab.id} type="button" aria-pressed={value===tab.id} onClick={()=>onChange(tab.id)} className={`min-h-11 rounded-lg px-3 text-sm font-bold ${value===tab.id?"bg-blue-700 text-white":"bg-slate-100 text-slate-700"}`}>{tab.label}</button>)}</div>;
}
export default function TranslationPanel({section,target,locale,title,refreshKey=0,hideSource=false}:{section:string;target:Target;locale:TranslationLocale;title:string;refreshKey?:number;hideSource?:boolean}) {
  const [data,setData]=useState<Detail|null>(null),[drafts,setDrafts]=useState<Record<string,string>>({}),[baselines,setBaselines]=useState<Record<string,Row>>({}),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  const [loadedLocale,setLoadedLocale]=useState<TranslationLocale|null>(null);
  const lock=useRef(false),index=languageTabs.findIndex(x=>x.id===locale)-1;
  useEffect(()=>{if(locale==="ko")return;const controller=new AbortController(),params=new URLSearchParams({section,kind:target.kind,id:String(target.id),field:target.field});
    void fetch(`/api/admin/localization?${params}`,{cache:"no-store",signal:controller.signal}).then(async r=>{const v=await r.json();if(!r.ok||!v.success)throw Error(v.message||"번역을 불러오지 못했습니다.");if(!controller.signal.aborted){setData(v);setDrafts(current=>Object.hasOwn(current,locale)?current:{...current,[locale]:v.translations[index]?.translatedText??""});setBaselines(current=>Object.hasOwn(current,locale)?current:{...current,[locale]:v.translations[index]});setLoadedLocale(locale);setMessage("");}}).catch(e=>{if(!controller.signal.aborted)setMessage(e instanceof Error?e.message:"번역을 불러오지 못했습니다.");});return()=>controller.abort();
  },[section,target.kind,target.id,target.field,index,locale,refreshKey]);
  useEffect(()=>{if(message!=="저장했습니다.")return;const timer=window.setTimeout(()=>setMessage(current=>current==="저장했습니다."?"":current),3000);return()=>window.clearTimeout(timer);},[message]);
  const dirty=busy || Object.entries(drafts).some(([key,value])=>value!==(baselines[key]?.translatedText??""));
  if(locale==="ko")return <span hidden data-translation-dirty={dirty ? "true" : undefined}/>;
  const row=loadedLocale===locale?baselines[locale]:undefined, text=drafts[locale]??"";
  async function save(){if(!data||!row||lock.current)return;lock.current=true;setBusy(true);setMessage("");
    try{const response=await fetch("/api/admin/localization",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"translation",target:data.target,locale,text,sourceHash:row.sourceHash,revision:row.revision??0,expectedText:row.translatedText??null})});const result=await response.json();if(!response.ok||!result.success)throw Error(result.message||"저장하지 못했습니다.");
      const params=new URLSearchParams({section,kind:target.kind,id:String(target.id),field:target.field});const latest=await fetch(`/api/admin/localization?${params}`,{cache:"no-store"}),value=await latest.json();if(!latest.ok||!value.success)throw Error("저장 후 다시 불러오지 못했습니다.");setData(value);setDrafts(current=>({...current,[locale]:value.translations[index]?.translatedText??""}));setBaselines(current=>({...current,[locale]:value.translations[index]}));setMessage("저장했습니다.");
    }catch(e){setMessage(e instanceof Error?e.message:"저장하지 못했습니다.");}finally{lock.current=false;setBusy(false);}}
  const singleLine=target.field==="name" || target.kind==="ORIGIN";
  const richOrigin=target.kind==="MENU" && target.field==="origin";
  const source=data?.foreign||data?.korean||"";
  return <section data-translation-dirty={dirty ? "true" : undefined} className="space-y-2 rounded-xl border border-slate-200 p-3"><h3 className="font-bold">{title}{row && label(row.state) && <span className="ml-2 text-xs font-normal text-orange-600">{label(row.state)}</span>}</h3>{!hideSource&&<p className="whitespace-pre-wrap text-sm text-slate-600">번역 원문: {(richOrigin?decodeQrOriginDocument(source).text:source)||"없음"}</p>}{richOrigin ? row && <OriginDescriptionEditor key={`${locale}-${target.id}`} value={text} onChange={value=>setDrafts(current=>({...current,[locale]:value}))} disabled={busy}/> : singleLine ? <input disabled={busy} aria-label={`${title} 번역`} className="w-full rounded-lg border p-2 text-sm" value={text} onChange={event=>setDrafts(current=>({...current,[locale]:event.target.value}))} /> : <textarea disabled={busy} aria-label={`${title} 번역`} rows={target.field==="detail" ? 6 : 3} className="w-full rounded-lg border p-2 text-sm" value={text} onChange={event=>setDrafts(current=>({...current,[locale]:event.target.value}))} />}<button type="button" className="min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50" disabled={busy||!row?.sourceHash||(row.state==="CURRENT" && !dirty)||!(richOrigin?decodeQrOriginDocument(text).text.trim():text.trim())} onClick={()=>void save()}>번역 저장</button>{message&&<p role="status" className="text-sm">{message}</p>}</section>;
}
