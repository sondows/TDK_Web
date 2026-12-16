"use client";
import { useEffect, useState } from "react";
import TranslationPanel, { type TranslationLocale } from "./TranslationPanel";
type Target={kind:"CATEGORY"|"GROUP"|"OPTION"|"ORIGIN";id:number;field:string;label:string;menuIds?:number[]};
export default function MenuRelatedTranslations({menuId,categoryId,locale}:{menuId:number;categoryId:number|null;locale:TranslationLocale}) {
  const [items,setItems]=useState<Target[]>([]),[error,setError]=useState(false);
  useEffect(()=>{const controller=new AbortController();void fetch("/api/admin/localization?section=menu",{cache:"no-store",signal:controller.signal}).then(async response=>{const data=await response.json();if(!response.ok||!data.success)throw Error();if(!controller.signal.aborted)setItems((data.items as Target[]).filter(item=>item.kind==="CATEGORY"?item.id===categoryId:["GROUP","OPTION","ORIGIN"].includes(item.kind)&&item.menuIds?.includes(menuId)));}).catch(()=>{if(!controller.signal.aborted)setError(true);});return()=>controller.abort();},[menuId,categoryId]);
  if(error)return <p className="text-sm text-red-700">분류·옵션·원산지 번역을 불러오지 못했습니다.</p>;
  return <>{items.map(item=><TranslationPanel key={`${item.kind}-${item.id}-${item.field}`} section="menu" target={item} locale={locale} title={item.label}/>)}</>;
}
