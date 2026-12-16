"use client";
import { useEffect, useRef, useState } from "react";
import { unlinkedLocalizationItems } from "@/lib/information-localization-list";
import { languageTabs } from "./TranslationPanel";

type Item={kind:string;id:number;field:string;label:string;enabled?:boolean;menuIds?:number[]};
type Translation={translatedText:string|null;sourceHash:string|null;state:string;revision?:number};
type Detail={target:Item;korean:string|null;foreign:string|null;sourceRevision:number;translations:Translation[]};
const locales=languageTabs.filter(locale=>locale.id!=="ko");
const status=(value:string)=>value==="CURRENT"?"":value==="STALE"?"원문 변경":value==="LEGACY_UNVERIFIED"?"기존 번역 확인 필요":"미번역";
export default function LocalizationManager({section,unlinkedOnly=false,kindFilter}:{section:string;unlinkedOnly?:boolean;kindFilter?:"CATEGORY"|"OPTIONS"}) {
  const [items,setItems]=useState<Item[]>([]),[selected,setSelected]=useState<Item|null>(null),[detail,setDetail]=useState<Detail|null>(null);
  const [foreign,setForeign]=useState(""),[texts,setTexts]=useState<string[]>(()=>locales.map(()=>"")),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  const requestId=useRef(0), lock=useRef(false);
  useEffect(()=>{const controller=new AbortController();void fetch(`/api/admin/localization?section=${encodeURIComponent(section)}`,{cache:"no-store",signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok||!data.success)throw Error();let rows=unlinkedOnly?unlinkedLocalizationItems(data.items as Item[]):data.items as Item[];if(kindFilter)rows=rows.filter(item=>kindFilter==="CATEGORY"?item.kind==="CATEGORY":["GROUP","OPTION"].includes(item.kind));setItems(rows);}).catch(()=>{if(!controller.signal.aborted)setMessage("목록을 불러오지 못했습니다.");});return()=>controller.abort();},[section,unlinkedOnly,kindFilter]);
  useEffect(()=>{if(message!=="저장했습니다.")return;const timer=window.setTimeout(()=>setMessage(current=>current==="저장했습니다."?"":current),3000);return()=>window.clearTimeout(timer);},[message]);
  async function load(item:Item,preserve:boolean,changedIndex?:number) {
    const sequence=++requestId.current,query=new URLSearchParams({section,kind:item.kind,id:String(item.id),field:item.field});
    const response=await fetch(`/api/admin/localization?${query}`,{cache:"no-store"}),value=await response.json();
    if(!response.ok||!value.success)throw Error(value.message||"번역을 불러오지 못했습니다.");
    if(sequence!==requestId.current)return;
    if(!preserve){setDetail(value);setForeign(value.foreign??"");setTexts(value.translations.map((x:Translation)=>x.translatedText??""));}
    else {
      setDetail(previous=>previous ? {...value,translations:previous.translations.map((row,i)=>changedIndex===i ? value.translations[i] : changedIndex===undefined ? {...row,sourceHash:value.translations[i].sourceHash,state:value.translations[i].state} : row)} : value);
      if(changedIndex!==undefined) setTexts(previous=>previous.map((v,i)=>i===changedIndex ? value.translations[i].translatedText??"" : v));
      else setForeign(value.foreign??"");
    }
  }
  async function choose(item:Item){if(lock.current)return;
    if(detail && (foreign!==(detail.foreign??"") || texts.some((text,index)=>text!==(detail.translations[index].translatedText??"")))) {setMessage("저장하지 않은 번역을 먼저 저장해 주세요.");return;}
    setSelected(item);setDetail(null);setMessage("");try{await load(item,false);}catch(error){setMessage(error instanceof Error?error.message:"번역을 불러오지 못했습니다.");}}
  async function save(action:"source"|"translation",index?:number) {
    if(!detail||!selected||lock.current)return;
    lock.current=true;setBusy(true);setMessage("");
    try { const row=index===undefined?null:detail.translations[index];
      const body=action==="source"?{action,target:detail.target,text:foreign,revision:detail.sourceRevision}:{action,target:detail.target,locale:locales[index!].id,text:texts[index!],sourceHash:row?.sourceHash,revision:row?.revision??0,expectedText:row?.translatedText??null};
      const response=await fetch("/api/admin/localization",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),value=await response.json();
      if(!response.ok||!value.success)throw Error(value.message||"저장하지 못했습니다.");
      await load(selected,true,index);setMessage("저장했습니다.");
    }catch(error){setMessage(error instanceof Error?error.message:"저장하지 못했습니다.");}finally{lock.current=false;setBusy(false);}
  }
  const editableSource=selected?.kind==="KNOWLEDGE"||selected?.kind==="MENU"&&selected.field==="detail";
  return <section data-translation-dirty={detail && (foreign!==(detail.foreign??"") || texts.some((text,index)=>text!==(detail.translations[index].translatedText??""))) ? "true" : undefined} className="grid min-w-0 gap-4 lg:grid-cols-[minmax(220px,1fr)_minmax(0,2fr)]"><div className="min-w-0 rounded-xl border bg-white p-3"><h2 className="mb-2 font-bold">항목 선택</h2><div className="max-h-[60vh] overflow-y-auto">{items.map(item=><button key={`${item.kind}-${item.id}-${item.field}`} type="button" disabled={busy} onClick={()=>void choose(item)} className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${selected?.kind===item.kind&&selected.id===item.id&&selected.field===item.field?"bg-blue-100 font-bold":"hover:bg-slate-100"}`}>{item.label}{item.enabled===false&&" · 사용 OFF"}</button>)}{!items.length&&<p className="text-sm text-slate-500">등록된 항목이 없습니다.</p>}</div></div>
    <div className="min-w-0 rounded-xl border bg-white p-4">{!selected?<p className="text-sm text-slate-500">항목을 선택하세요.</p>:!detail?<p>불러오는 중…</p>:<><h2 className="font-bold">{selected.label}</h2><label className="mt-3 block text-sm font-bold">한국어 원문<textarea className="mt-1 min-h-24 w-full rounded-lg border bg-slate-50 p-2 font-normal" readOnly value={detail.korean??""}/></label>
      {editableSource&&<div className="mt-3"><label className="block text-sm font-bold">외국인용 한국어 설명<textarea className="mt-1 min-h-24 w-full rounded-lg border p-2 font-normal" value={foreign} onChange={event=>setForeign(event.target.value)} /></label><p className="text-xs text-slate-500">비우면 기존 한국어 원문을 사용합니다.</p><button type="button" className="mt-2 rounded-lg border px-3 py-2 text-sm" disabled={busy} onClick={()=>void save("source")}>설명 저장</button></div>}
      <div className="mt-4 grid gap-3 md:grid-cols-2">{locales.map((locale,index)=>{const row=detail.translations[index];return <div key={locale.id} className="min-w-0 rounded-lg border p-3"><label className="block text-sm font-bold">{locale.label} {status(row.state)&&<span className="text-xs font-normal text-orange-600">{status(row.state)}</span>}{kindFilter && selected.field==="name"?<input disabled={busy} className="mt-2 w-full rounded-lg border p-2 font-normal" value={texts[index]??""} onChange={event=>setTexts(previous=>previous.map((v,i)=>i===index?event.target.value:v))}/>:<textarea disabled={busy} className="mt-2 min-h-28 w-full rounded-lg border p-2 font-normal" value={texts[index]??""} onChange={event=>setTexts(previous=>previous.map((v,i)=>i===index?event.target.value:v))}/>}</label><button type="button" className="mt-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={busy||!row.sourceHash||!texts[index]?.trim()} onClick={()=>void save("translation",index)}>저장</button></div>;})}</div></>}
      {message&&<p className="mt-3 text-sm text-slate-700" role="status">{message}</p>}</div></section>;
}
