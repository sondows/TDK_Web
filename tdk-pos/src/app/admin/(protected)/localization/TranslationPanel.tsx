"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import OriginDescriptionEditor from "@/app/admin/menus/descriptions/OriginDescriptionEditor";
import { decodeQrOriginDocument } from "@/lib/qr-menu-description-model";
import { loadLocalization, postLocalization, type LocalizationDetail, type LocalizationRow, type LocalizationTarget } from "@/lib/localization-client";

export const languageTabs=[{id:"ko",label:"한국어"},{id:"en",label:"영어"},{id:"ja",label:"일본어"},{id:"zh-CN",label:"중국어 간체"},{id:"zh-TW",label:"중국어 번체"}] as const;
export type TranslationLocale=typeof languageTabs[number]["id"];
const label=(state:string)=>state==="CURRENT"?"":state==="STALE"?"원문 변경":state==="LEGACY_UNVERIFIED"?"기존 번역 확인 필요":"미번역";
export function LanguageTabs({value,onChange,includeForeignSource=false}:{value:TranslationLocale|"foreign-source";onChange:(value:TranslationLocale|"foreign-source")=>void;includeForeignSource?:boolean}) {
  const tabs=includeForeignSource ? [languageTabs[0],{id:"foreign-source" as const,label:"외국인용 원문"},...languageTabs.slice(1)] : languageTabs;
  return <div className="flex flex-wrap gap-2" role="group" aria-label="언어 선택">{tabs.map(tab=><button key={tab.id} type="button" aria-pressed={value===tab.id} onClick={()=>onChange(tab.id)} className={`min-h-11 rounded-lg px-3 text-sm font-bold ${value===tab.id?"bg-blue-700 text-white":"bg-slate-100 text-slate-700"}`}>{tab.label}</button>)}</div>;
}

export function TranslationFields({ target, title, row, text, onChange, disabled, originEditorKey, source, dirty, children, multilineName = false }: {
  target: LocalizationTarget;
  title: string;
  row?: LocalizationRow;
  text: string;
  onChange: (text: string) => void;
  disabled: boolean;
  originEditorKey: string | number;
  source?: string;
  dirty?: boolean;
  children?: ReactNode;
  multilineName?: boolean;
}) {
  const richOrigin = target.kind === "MENU" && target.field === "origin";
  const singleLine = (target.field === "name" && !multilineName) || target.kind === "ORIGIN";
  return <section data-translation-dirty={dirty ? "true" : undefined} className="space-y-2 rounded-xl border border-slate-200 p-3">
    <h3 className="font-bold">{title}{row && label(row.state) && <span className="ml-2 text-xs font-normal text-orange-600">{label(row.state)}</span>}</h3>
    {source !== undefined && <p className="whitespace-pre-wrap text-sm text-slate-600">번역 원문: {(richOrigin ? decodeQrOriginDocument(source).text : source) || "없음"}</p>}
    {richOrigin ? row && <OriginDescriptionEditor key={originEditorKey} value={text} onChange={onChange} disabled={disabled} /> : singleLine
      ? <input disabled={disabled} aria-label={`${title} 번역`} className="w-full rounded-lg border p-2 text-sm" value={text} onChange={event => onChange(event.target.value)} />
      : <textarea disabled={disabled} aria-label={`${title} 번역`} rows={multilineName ? 2 : target.field === "detail" ? 6 : 3} className="w-full rounded-lg border p-2 text-sm" value={text} onChange={event => onChange(event.target.value)} />}
    {children}
  </section>;
}

export default function TranslationPanel({section,target,locale,title,refreshKey=0,hideSource=false}:{
  section:string;target:LocalizationTarget;locale:TranslationLocale;title:string;refreshKey?:number;hideSource?:boolean;
}) {
  const [data,setData]=useState<LocalizationDetail|null>(null),[drafts,setDrafts]=useState<Record<string,string>>({}),[baselines,setBaselines]=useState<Record<string,LocalizationRow>>({}),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  const [loadedLocale,setLoadedLocale]=useState<TranslationLocale|null>(null);
  const lock=useRef(false),index=languageTabs.findIndex(x=>x.id===locale)-1;
  const { kind, id, field } = target;
  useEffect(() => {
    if (locale === "ko") return;
    const controller = new AbortController();
    void loadLocalization(section, { kind, id, field }, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      setData(value);
      setDrafts(current => Object.hasOwn(current, locale) ? current : { ...current, [locale]: value.translations[index]?.translatedText ?? "" });
      setBaselines(current => Object.hasOwn(current, locale) ? current : { ...current, [locale]: value.translations[index] });
      setLoadedLocale(locale);
      setMessage("");
    }).catch(error => {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "번역을 불러오지 못했습니다.");
    });
    return () => controller.abort();
  }, [section, kind, id, field, index, locale, refreshKey]);
  useEffect(()=>{if(message!=="저장했습니다.")return;const timer=window.setTimeout(()=>setMessage(current=>current==="저장했습니다."?"":current),3000);return()=>window.clearTimeout(timer);},[message]);
  const dirty=busy || Object.entries(drafts).some(([key,value])=>value!==(baselines[key]?.translatedText??""));
  const row=loadedLocale===locale?baselines[locale]:undefined, text=drafts[locale]??"";
  const richOrigin=target.kind==="MENU" && target.field==="origin";
  if(locale==="ko")return <span hidden data-translation-dirty={dirty ? "true" : undefined}/>;
  async function save() {
    if (!data || !row || locale === "ko" || lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await postLocalization(data.target, { locale, text, baseline: row });
      const value = await loadLocalization(section, target);
      setData(value);
      setDrafts(current => ({ ...current, [locale]: value.translations[index]?.translatedText ?? "" }));
      setBaselines(current => ({ ...current, [locale]: value.translations[index] }));
      setMessage("저장했습니다.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "저장하지 못했습니다.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return <TranslationFields target={target} title={title} row={row} text={text} disabled={busy} dirty={dirty}
    originEditorKey={`${locale}-${id}`} source={hideSource ? undefined : data?.foreign || data?.korean || ""}
    onChange={value => setDrafts(current => ({ ...current, [locale]: value }))}>
    <button type="button" className="min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50"
      disabled={busy || !row?.sourceHash || (row.state === "CURRENT" && !dirty) || !(richOrigin ? decodeQrOriginDocument(text).text.trim() : text.trim())}
      onClick={() => void save()}>번역 저장</button>
    {message && <p role="status" className="text-sm">{message}</p>}
  </TranslationFields>;
}
