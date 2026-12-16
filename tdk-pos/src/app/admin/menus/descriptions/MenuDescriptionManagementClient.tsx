"use client";
import { readJsonResponse } from "@/lib/api-response";

import { useEffect, useMemo, useState } from "react";
import { qrMenuDescriptionStatus, type QrMenuDescriptionDraft } from "@/lib/qr-menu-description-model";
import OriginDescriptionEditor from "./OriginDescriptionEditor";
import TranslationPanel, { languageTabs } from "@/app/admin/(protected)/localization/TranslationPanel";

export type MenuDescriptionAdminMenu = { menuId: number; name: string; categoryId: number | null; categoryName: string };
export type MenuDescriptionAdminRecord = { menuId: number; shortDescription: string; detailDescription: string; originDescription: string; foreignKoreanDescription?: string | null; foreignKoreanShortDescription?: string | null; localizationRevision?: number };
type SavedRecord = QrMenuDescriptionDraft & { foreignKoreanDescription: string; foreignKoreanShortDescription: string; localizationRevision: number };

const emptyRecord = (): SavedRecord => ({ shortDescription: "", detailDescription: "", originDescription: "", foreignKoreanDescription: "", foreignKoreanShortDescription: "", localizationRevision: 0 });
const toDraft = (record?: MenuDescriptionAdminRecord): SavedRecord => record ? ({
  shortDescription: record.shortDescription,
  detailDescription: record.detailDescription,
  originDescription: record.originDescription,
  foreignKoreanDescription: record.foreignKoreanDescription ?? "",
  foreignKoreanShortDescription: record.foreignKoreanShortDescription ?? "",
  localizationRevision: record.localizationRevision ?? 0,
}) : emptyRecord();

export default function MenuDescriptionManagementClient({ initialMenus, initialRecords, initialError, localizationAvailable, shortSourceAvailable=false, integrated=false, canEditMenu=true }: {
  initialMenus: MenuDescriptionAdminMenu[];
  initialRecords: MenuDescriptionAdminRecord[];
  initialError: string;
  localizationAvailable: boolean;
  shortSourceAvailable?: boolean;
  integrated?:boolean;
  canEditMenu?:boolean;
}) {
  const [records, setRecords] = useState(() => new Map(initialRecords.map(record => [record.menuId, toDraft(record)])));
  const [selectedMenuId, setSelectedMenuId] = useState<number | null>(initialMenus[0]?.menuId ?? null);
  const [draft, setDraft] = useState(() => toDraft(initialRecords.find(record => record.menuId === initialMenus[0]?.menuId)));
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(initialError);
  const [tab,setTab]=useState<"name"|"short"|"detail"|"origin">("name");
  const [visitedTabs,setVisitedTabs]=useState<Set<string>>(()=>new Set(["name"]));
  const [translationRefresh,setTranslationRefresh]=useState(0);
  useEffect(()=>{if(message!=="외국인용 설명을 저장했습니다." && message!=="메뉴 설명을 저장했습니다.")return;const timer=window.setTimeout(()=>setMessage(current=>current===message?"":current),3000);return()=>window.clearTimeout(timer);},[message]);

  const selectedMenu = initialMenus.find(menu => menu.menuId === selectedMenuId) ?? null;
  const savedDraft = selectedMenuId === null ? emptyRecord() : records.get(selectedMenuId) ?? emptyRecord();
  const dirty = JSON.stringify(draft) !== JSON.stringify(savedDraft);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty || document.querySelector('[data-translation-dirty="true"]')) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const filteredMenus = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("ko-KR");
    return initialMenus.filter(menu => !query || `${menu.name} ${menu.categoryName}`.toLocaleLowerCase("ko-KR").includes(query));
  }, [initialMenus, search]);
  const groupedMenus = useMemo(() => {
    const groups = new Map<string, { label: string; menus: MenuDescriptionAdminMenu[] }>();
    for (const menu of filteredMenus) {
      const key = menu.categoryId === null ? "uncategorized" : String(menu.categoryId);
      const group = groups.get(key) ?? { label: menu.categoryName, menus: [] };
      group.menus.push(menu);
      groups.set(key, group);
    }
    return [...groups.entries()];
  }, [filteredMenus]);

  const selectMenu = (menuId: number) => {
    if (menuId === selectedMenuId || busy) return;
    if (dirty || document.querySelector('[data-translation-dirty="true"], [data-information-dirty="true"]')) { setMessage("저장하지 않은 내용이 있습니다. 저장한 후 메뉴를 변경해 주세요."); return; }
    setSelectedMenuId(menuId);
    setVisitedTabs(new Set([tab]));
    const next = records.get(menuId);
    setDraft(next ? { ...next } : emptyRecord());
    setMessage("");
  };

  const save = async (sourceField: "short" | "detail" | "korean" = "korean") => {
    if (!selectedMenu || busy) return;
    if (integrated && document.querySelector('[data-translation-dirty="true"]')) { setMessage("저장하지 않은 번역을 먼저 저장해 주세요."); return; }
    setBusy(true); setMessage("");
    try {
      if (sourceField !== "korean") {
        const target={kind:"MENU",id:selectedMenu.menuId,field:sourceField};
        const text=sourceField==="short"?draft.foreignKoreanShortDescription:draft.foreignKoreanDescription;
        const response=await fetch("/api/admin/localization",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"source",target,text,revision:draft.localizationRevision})});
        const result=await readJsonResponse(response,response.url,"번역용 설명") as {success?:boolean;message?:string};
        if (!response.ok || !result.success) throw new Error(result.message || "번역용 설명을 저장하지 못했습니다.");
        const query=new URLSearchParams({section:"menu",kind:"MENU",id:String(selectedMenu.menuId),field:"detail"});
        const latest=await fetch(`/api/admin/localization?${query}`,{cache:"no-store"}),payload=await latest.json();
        if (!latest.ok || !payload.success) throw new Error("저장 후 최신 설명을 불러오지 못했습니다.");
        const next={...savedDraft,foreignKoreanDescription:payload.foreign??"",foreignKoreanShortDescription:sourceField==="short"?text.replace(/\r\n?/g,"\n").trim():savedDraft.foreignKoreanShortDescription,localizationRevision:payload.sourceRevision};
        setRecords(current=>new Map(current).set(selectedMenu.menuId,next));setDraft(current=>({...current,...(sourceField==="short"?{foreignKoreanShortDescription:next.foreignKoreanShortDescription}:{foreignKoreanDescription:next.foreignKoreanDescription}),localizationRevision:next.localizationRevision}));setTranslationRefresh(value=>value+1);setMessage("외국인용 설명을 저장했습니다.");return;
      }
      const response = await fetch(`/api/admin/menu-descriptions/${selectedMenu.menuId}`, {
        method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shortDescription: draft.shortDescription,
          detailDescription: draft.detailDescription,
          originDescription: draft.originDescription,
          preserveOrigin: draft.originDescription === savedDraft.originDescription,
          preserveShort: integrated && tab!=="short",
          preserveDetail: integrated && tab!=="detail",
          ...(integrated && tab!=="origin" ? {preserveOrigin:true} : {}),
        }),
      });
      const payload = await readJsonResponse(response, response.url, "API request") as { success?: boolean; record?: MenuDescriptionAdminRecord; message?: string };
      if (!response.ok || !payload.success || !payload.record) throw new Error(payload.message ?? "메뉴 설명을 저장하지 못했습니다.");
      const next = toDraft({ ...payload.record, shortDescription:!integrated || tab==="short"?draft.shortDescription:savedDraft.shortDescription, detailDescription:!integrated || tab==="detail"?draft.detailDescription:savedDraft.detailDescription, originDescription:!integrated || tab==="origin"?draft.originDescription:savedDraft.originDescription, foreignKoreanShortDescription:savedDraft.foreignKoreanShortDescription, foreignKoreanDescription: payload.record.foreignKoreanDescription === undefined ? savedDraft.foreignKoreanDescription : payload.record.foreignKoreanDescription, localizationRevision: payload.record.localizationRevision ?? savedDraft.localizationRevision });
      setRecords(current => new Map(current).set(selectedMenu.menuId, next));
      setDraft({ ...draft, localizationRevision:next.localizationRevision });
      setTranslationRefresh(value=>value+1);
      setMessage("메뉴 설명을 저장했습니다.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "메뉴 설명을 저장하지 못했습니다.");
    } finally { setBusy(false); }
  };

  return <div className="space-y-4">
    {message && <p className={`rounded-xl p-3 text-sm ${message.includes("못") || message.includes("입력") || message.includes("확인") ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-700"}`} role="status">{message}</p>}
    <div className="grid gap-4 lg:grid-cols-[minmax(220px,280px)_minmax(0,1fr)]">
      <aside aria-label="메뉴 목록" className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3">
        <label className="block text-sm font-semibold">메뉴 검색<input className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 px-3 font-normal" onChange={event => setSearch(event.target.value)} placeholder="메뉴명 또는 분류" type="search" value={search} /></label>
        <div className="mt-3 max-h-[65vh] space-y-3 overflow-y-auto overscroll-contain">
          {groupedMenus.map(([categoryId, group]) => <section key={categoryId}><h2 className="px-2 py-1 text-xs font-bold text-slate-500">{group.label}</h2><ul className="space-y-1">{group.menus.map(menu => {
            const status = qrMenuDescriptionStatus(records.get(menu.menuId) ?? emptyRecord());
            return <li key={menu.menuId}><button aria-current={selectedMenuId === menu.menuId ? "true" : undefined} className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm ${selectedMenuId === menu.menuId ? "bg-blue-50 font-bold text-blue-800" : "hover:bg-slate-50"}`} disabled={busy} onClick={() => selectMenu(menu.menuId)} type="button"><span className="min-w-0 truncate">{menu.name}</span><span className={`shrink-0 text-[11px] ${status === "작성 완료" ? "text-emerald-700" : status === "일부 작성" ? "text-amber-700" : "text-slate-400"}`}>{status}</span></button></li>;
          })}</ul></section>)}
          {filteredMenus.length === 0 && <p className="px-2 py-6 text-center text-sm text-slate-500">검색 결과가 없습니다.</p>}
        </div>
      </aside>

      <section aria-label="메뉴 설명 편집" className="min-w-0 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        {selectedMenu ? <>
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-extrabold">{selectedMenu.name}</h2>{dirty && <span className="text-xs font-semibold text-amber-700">저장되지 않음</span>}</div>
          {integrated && <div className="flex flex-wrap gap-2" role="tablist" aria-label="번역 항목">{([{id:"name",label:"메뉴명"},{id:"short",label:"간단설명"},{id:"detail",label:"상세설명"},{id:"origin",label:"원산지"}] as const).map(item=><button key={item.id} type="button" role="tab" aria-selected={tab===item.id} onClick={()=>{setTab(item.id);setVisitedTabs(current=>new Set(current).add(item.id));}} className={`min-h-11 rounded-lg px-3 text-sm font-bold ${tab===item.id?"bg-blue-700 text-white":"bg-slate-100 text-slate-700"}`}>{item.label}</button>)}</div>}
          {!canEditMenu && <p className="text-xs text-slate-500">QR 한국어 설명은 메뉴 관리 권한이 필요하며 번역용 설명과 번역은 편집할 수 있습니다.</p>}
          <div className="space-y-5">
          <section hidden={integrated && tab!=="name"} className="space-y-2"><h3 className="font-bold">한국어 메뉴명</h3><p className="rounded-lg bg-slate-50 p-3 text-sm">{selectedMenu.name}</p></section>

          <section hidden={integrated && tab!=="short"} className="space-y-2"><label className="block font-bold" htmlFor="qr-menu-short-description">한국어 간단설명</label><textarea id="qr-menu-short-description" className="min-h-24 w-full resize-y rounded-xl border border-slate-300 p-3 text-sm leading-6" disabled={!canEditMenu || busy} maxLength={1000} onChange={event => setDraft(current => ({ ...current, shortDescription: event.target.value }))} placeholder="QR 메뉴 카드에 표시할 짧은 설명" value={draft.shortDescription} />
          <button type="button" className="min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50" disabled={busy || !canEditMenu || draft.shortDescription===savedDraft.shortDescription} onClick={()=>void save()}>설명 저장</button></section>

          <section hidden={integrated && tab!=="detail"} className="space-y-2"><label className="block font-bold" htmlFor="qr-menu-detail-description">한국어 상세설명</label><textarea id="qr-menu-detail-description" className="min-h-40 w-full resize-y rounded-xl border border-slate-300 p-3 text-sm leading-6" disabled={!canEditMenu || busy} maxLength={10000} onChange={event => setDraft(current => ({ ...current, detailDescription: event.target.value }))} placeholder="메뉴를 선택했을 때 보여줄 자세한 설명. 줄바꿈은 그대로 보존됩니다." value={draft.detailDescription} /><button type="button" className="min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50" disabled={busy || !canEditMenu || draft.detailDescription===savedDraft.detailDescription} onClick={()=>void save()}>설명 저장</button></section>

          <section hidden={integrated && tab!=="origin"} className="space-y-2"><h3 className="font-bold">한국어 원산지</h3><p className="text-xs text-slate-500">고객에게 안내할 원산지 정보를 자유롭게 입력해 주세요.</p><OriginDescriptionEditor key={selectedMenuId} value={draft.originDescription} onChange={originDescription => setDraft(current => ({ ...current, originDescription }))} disabled={busy || !canEditMenu} /><button type="button" className="min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50" disabled={busy || !canEditMenu || draft.originDescription===savedDraft.originDescription} onClick={()=>void save()}>원산지 저장</button></section>

          </div>
          {integrated && <div className="space-y-5">
            <section hidden={tab!=="short"} className="space-y-2"><label className="block font-bold" htmlFor="foreign-korean-short">외국인용 간단설명</label><textarea id="foreign-korean-short" rows={3} maxLength={10000} className="w-full rounded-xl border border-slate-300 p-3 text-sm disabled:bg-slate-100" value={draft.foreignKoreanShortDescription} disabled={!shortSourceAvailable || busy} onChange={event=>setDraft(current=>({...current,foreignKoreanShortDescription:event.target.value}))} /><p className="text-sm text-slate-500">{shortSourceAvailable?"비워두면 QR 간단설명을 번역 원문으로 사용합니다.":"간단설명 저장을 위한 DB 변경이 적용되지 않아 QR 간단설명을 사용합니다."}</p><button type="button" className="min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50" disabled={!shortSourceAvailable || busy || draft.foreignKoreanShortDescription===savedDraft.foreignKoreanShortDescription} onClick={()=>void save("short")}>설명 저장</button></section>
            <section hidden={tab!=="detail"} className="space-y-2"><label className="block font-bold" htmlFor="foreign-korean-description">외국인용 상세설명</label><textarea id="foreign-korean-description" rows={6} className="w-full resize-y rounded-xl border border-slate-300 p-3 text-sm leading-6 disabled:bg-slate-100" maxLength={10000} disabled={!localizationAvailable || busy} onChange={event=>setDraft(current=>({...current,foreignKoreanDescription:event.target.value}))} value={draft.foreignKoreanDescription}/><p className="text-xs text-slate-500">비워두면 QR 상세설명을 번역 원문으로 사용합니다.</p><button type="button" className="min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50" disabled={busy || !localizationAvailable || draft.foreignKoreanDescription===savedDraft.foreignKoreanDescription} onClick={()=>void save("detail")}>설명 저장</button></section>
          </div>}
          {integrated && (["name","short","detail","origin"] as const).filter(field=>visitedTabs.has(field)).map(field=><div key={field} className="space-y-3" hidden={tab!==field}>{languageTabs.filter(language=>language.id!=="ko").map(language=><TranslationPanel key={`${selectedMenu.menuId}-${field}-${language.id}-${translationRefresh}`} section="menu" target={{kind:"MENU",id:selectedMenu.menuId,field}} locale={language.id} title={language.label} hideSource refreshKey={translationRefresh}/>)}</div>)}
        </> : <p className="py-12 text-center text-sm text-slate-500">표시할 메뉴가 없습니다.</p>}
      </section>
    </div>
  </div>;
}
