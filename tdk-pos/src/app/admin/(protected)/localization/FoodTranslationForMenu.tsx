"use client";
import { useEffect, useState } from "react";
import TranslationPanel, { type TranslationLocale } from "./TranslationPanel";

export default function FoodTranslationForMenu({menuId,locale}:{menuId:number;locale:TranslationLocale}) {
  const [entryId,setEntryId]=useState<number|null>(null),[error,setError]=useState(false);
  useEffect(()=>{const controller=new AbortController();void fetch("/api/admin/ai/knowledge",{cache:"no-store",signal:controller.signal}).then(async response=>{const data=await response.json();if(!response.ok||!data.success)throw Error();const row=(data.entries as Array<{kind:string;menuId:number|null;entryId:number}>).find(item=>item.kind==="FOOD"&&item.menuId===menuId);if(!controller.signal.aborted)setEntryId(row?.entryId??null);}).catch(()=>{if(!controller.signal.aborted)setError(true);});return()=>controller.abort();},[menuId]);
  if(error)return <p className="text-sm text-red-700">AI 음식 안내를 불러오지 못했습니다.</p>;
  return entryId ? <TranslationPanel section="food" target={{kind:"KNOWLEDGE",id:entryId,field:"content"}} locale={locale} title="AI 음식 안내"/> : <p className="text-sm text-slate-500">AI 음식 안내의 한국어 원문을 먼저 저장하세요.</p>;
}
