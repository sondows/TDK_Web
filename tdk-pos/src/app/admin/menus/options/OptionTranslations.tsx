"use client";
import {useEffect,useMemo,useState} from "react";
import type {listCommonOptions} from "@/lib/common-option-management";

type Entry=Awaited<ReturnType<typeof listCommonOptions>>[number];
type Locale="en"|"ja"|"zh-CN"|"zh-TW";
type Target={kind:"GROUP"|"OPTION";id:number;field:"name"|"description"};
type Row={translatedText:string|null;sourceHash:string|null;state:string;revision?:number;sourceText:string|null};
type Language={id:Locale;label:string};
const languages:Language[]=[{id:"en",label:"영어"},{id:"ja",label:"일본어"},{id:"zh-CN",label:"중국어 간체"},{id:"zh-TW",label:"중국어 번체"}];
const status=(state:string)=>state==="STALE"?"원문 변경":state==="LEGACY_UNVERIFIED"?"기존 번역 확인 필요":state==="CURRENT"?"":"미번역";
const keyOf=(target:Target)=>`${target.kind}:${target.id}:${target.field}`;
const fieldClass="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
export default function OptionTranslations({entry}:{entry:Entry}){
 const targets=useMemo<Target[]>(()=>[{kind:"GROUP",id:entry.id,field:"name"},...entry.options.flatMap(option=>[{kind:"OPTION" as const,id:option.id,field:"name" as const},{kind:"OPTION" as const,id:option.id,field:"description" as const}])],[entry]);
 const [rows,setRows]=useState<Record<string,Row>>({}),[drafts,setDrafts]=useState<Record<string,string>>({}),[busy,setBusy]=useState<Locale|null>(null),[message,setMessage]=useState<Record<string,string>>({});
 useEffect(()=>{let cancelled=false;void Promise.all(languages.flatMap(language=>targets.map(async target=>{
   const params=new URLSearchParams({section:"menu",kind:target.kind,id:String(target.id),field:target.field});
   const response=await fetch(`/api/admin/localization?${params}`,{cache:"no-store"});const data=await response.json();if(!response.ok||!data.success)throw Error(data.message||"번역을 불러오지 못했습니다.");
   const row=data.translations[languages.findIndex(item=>item.id===language.id)] as Row;
   return [`${language.id}:${keyOf(target)}`,row] as const;
 }))).then(items=>{if(cancelled)return;const next=Object.fromEntries(items);setRows(next);setDrafts(Object.fromEntries(items.map(([key,row])=>[key,row.translatedText??""])));}).catch(error=>{if(!cancelled)setMessage(current=>({...current,en:error instanceof Error?error.message:"번역을 불러오지 못했습니다."}));});return()=>{cancelled=true;};},[targets]);
 useEffect(()=>{const timers=languages.map(({id})=>{if(message[id]!=="저장했습니다.")return 0;return window.setTimeout(()=>setMessage(current=>current[id]==="저장했습니다."?{...current,[id]:""}:current),3000);});return()=>timers.forEach(timer=>window.clearTimeout(timer));},[message]);
 const targetsFor=(locale:Locale)=>targets.filter(target=>target.field!=="description"||Boolean(rows[`${locale}:${keyOf(target)}`]?.sourceText?.trim()));
 const localeDirty=(locale:Locale)=>targetsFor(locale).some(target=>{const key=`${locale}:${keyOf(target)}`;return (drafts[key]??"")!==(rows[key]?.translatedText??"");});
 async function save(locale:Locale){if(busy)return;setBusy(locale);setMessage(current=>({...current,[locale]:""}));let saved=0;
  try{for(const target of targetsFor(locale)){const key=`${locale}:${keyOf(target)}`,row=rows[key];if(!row?.sourceHash)throw Error("번역 원문을 확인한 뒤 다시 시도해 주세요.");const text=drafts[key]??"";if(!text.trim())throw Error(`${target.field==="name"?"고객 표시 제목 또는 선택 문구":"QR 설명"} 번역을 입력해 주세요.`);
    const response=await fetch("/api/admin/localization",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"translation",target,locale,text,sourceHash:row.sourceHash,revision:row.revision??0,expectedText:row.translatedText??null})});const result=await response.json();if(!response.ok||!result.success)throw Error(result.message||"저장하지 못했습니다.");saved++;
   }
   const refreshed=await Promise.all(targets.map(async target=>{const params=new URLSearchParams({section:"menu",kind:target.kind,id:String(target.id),field:target.field});const response=await fetch(`/api/admin/localization?${params}`,{cache:"no-store"});const data=await response.json();if(!response.ok||!data.success)throw Error("저장 후 번역을 다시 불러오지 못했습니다.");return [`${locale}:${keyOf(target)}`,data.translations[languages.findIndex(item=>item.id===locale)] as Row] as const;}));
   setRows(current=>({...current,...Object.fromEntries(refreshed)}));setDrafts(current=>({...current,...Object.fromEntries(refreshed.map(([key,row])=>[key,row.translatedText??""]))}));setMessage(current=>({...current,[locale]:"저장했습니다."}));
  }catch(error){if(saved){try{const refreshed=await Promise.all(targets.map(async target=>{const params=new URLSearchParams({section:"menu",kind:target.kind,id:String(target.id),field:target.field});const response=await fetch(`/api/admin/localization?${params}`,{cache:"no-store"});const data=await response.json();if(!response.ok||!data.success)throw Error();return [`${locale}:${keyOf(target)}`,data.translations[languages.findIndex(item=>item.id===locale)] as Row] as const;}));setRows(current=>({...current,...Object.fromEntries(refreshed)}));}catch{/* Keep the original save error visible; current drafts remain untouched. */}}setMessage(current=>({...current,[locale]:`${saved?`${saved}개 항목 저장됨. `:""}${error instanceof Error?error.message:"저장하지 못했습니다."}`}));}
  finally{setBusy(null);}
 }
 return <div className="grid grid-cols-1 gap-4">{languages.map(language=>{
  const visible=targetsFor(language.id),groupTarget=visible.find(target=>target.kind==="GROUP");
  const renderField=(target:Target,label:string)=>{const key=`${language.id}:${keyOf(target)}`,row=rows[key];return <label key={key} className="block min-w-0 space-y-0.5 text-sm font-medium"><span className="flex min-w-0 flex-nowrap items-baseline gap-x-2"><span className="shrink-0">{label}</span><span className="min-w-0 truncate text-xs font-normal text-slate-500">{rows[key]?.sourceText?.trim()||"원문 없음"}</span>{row&&status(row.state)&&<span className="shrink-0 text-xs font-normal text-orange-600">{status(row.state)}</span>}</span><input className={`${fieldClass} h-10 py-1.5`} aria-label={`${language.label} ${label}`} value={drafts[key]??""} disabled={busy===language.id} onChange={event=>setDrafts(current=>({...current,[key]:event.target.value}))}/></label>;};
  const optionTargets=entry.options.map((option,index)=>({index,name:visible.find(target=>target.kind==="OPTION"&&target.id===option.id&&target.field==="name"),description:visible.find(target=>target.kind==="OPTION"&&target.id===option.id&&target.field==="description")}));
  return <section key={language.id} className="space-y-2.5 rounded-xl border border-slate-200 p-4"><h3 className="text-base font-bold">{language.label}</h3>{groupTarget&&renderField(groupTarget,"고객 표시 제목")}
   {optionTargets.map(({index,name,description})=><div key={entry.options[index].id} className="grid grid-cols-2 gap-x-3 gap-y-2">{name&&renderField(name,`선택 ${index+1}`)}{description&&renderField(description,"QR 설명")}</div>)}
   <div className="flex flex-wrap items-center gap-3 pt-1"><button type="button" className="min-h-11 rounded-lg bg-blue-700 px-4 text-sm font-bold text-white disabled:opacity-50" disabled={busy!==null||!localeDirty(language.id)||visible.some(target=>!rows[`${language.id}:${keyOf(target)}`]?.sourceHash)} onClick={()=>void save(language.id)}>번역 저장</button>{message[language.id]&&<p role="status" className="text-sm">{message[language.id]}</p>}</div>
  </section>;
 })}</div>;
}
