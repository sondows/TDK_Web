"use client";
import { useEffect, useState } from "react";
import type { CommonOptionInput, listCommonOptions } from "@/lib/common-option-management";
import OptionTranslations from "./OptionTranslations";

type Entry = Awaited<ReturnType<typeof listCommonOptions>>[number];
const inputClass = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const buttonClass = "min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50";
const blank = (): CommonOptionInput => ({ id: null, expectedHash: null, managementName: "", title: "", active: true, defaultIndex: 0,
  options: [{ id: null, name: "", qrDescription: "", kitchenDescription: "" }, { id: null, name: "", qrDescription: "", kitchenDescription: "" }] });
const draftOf = (entry: Entry): CommonOptionInput => ({ id: entry.id, expectedHash: entry.expectedHash, managementName: entry.managementName,
  title: entry.title, active: entry.active, defaultIndex: entry.defaultIndex,
  options: entry.options.map(option => ({ id: option.id, name: option.name, qrDescription: option.qrDescription, kitchenDescription: option.kitchenDescription })) });

export default function CommonOptionManager({ initialOptions }: { initialOptions: Entry[] }) {
  const [entries,setEntries] = useState(initialOptions);
  const [selected,setSelected] = useState<number | null>(null);
  const [draft,setDraft] = useState<CommonOptionInput | null>(null);
  const [tab,setTab] = useState<"basic"|"translations">("basic");
  const [search,setSearch] = useState("");
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [confirmDelete,setConfirmDelete] = useState(false);
  const entry = entries.find(item => item.id === selected);
  const dirty = draft !== null && (selected === null || !entry || JSON.stringify(draft) !== JSON.stringify(draftOf(entry)));
  useEffect(() => { if (message !== "저장했습니다.") return; const timer = window.setTimeout(() => setMessage(""),3000); return () => window.clearTimeout(timer); }, [message]);
  useEffect(() => { const warn = (event: BeforeUnloadEvent) => { if (dirty || document.querySelector('[data-translation-dirty="true"]')) { event.preventDefault(); event.returnValue = ""; } }; window.addEventListener("beforeunload",warn); return () => window.removeEventListener("beforeunload",warn); }, [dirty]);
  function choose(next: Entry | null) {
    if (busy) return;
    if (dirty || document.querySelector('[data-translation-dirty="true"]')) { setMessage("저장하지 않은 내용을 먼저 저장해 주세요."); return; }
    setSelected(next?.id ?? null); setDraft(next ? draftOf(next) : blank()); setTab("basic"); setMessage("");
  }
  // Keep the existing clone flow available even though its button is no longer shown.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  function duplicate() {
    if (!entry || dirty || document.querySelector('[data-translation-dirty="true"]')) { setMessage("저장하지 않은 내용을 먼저 저장해 주세요."); return; }
    const copy = draftOf(entry); setSelected(null); setDraft({ ...copy, id: null, expectedHash: null, managementName: `${copy.managementName} 복사`, cloneSource: { id: entry.id, expectedHash: entry.expectedHash, optionIds: entry.options.map(option => option.id) }, options: copy.options.map(option => ({ ...option, id: null })) }); setTab("basic");
  }
  function requestDelete() {
    if (!entry || busy) return;
    if (dirty || document.querySelector('[data-translation-dirty="true"]')) { setMessage("저장하지 않은 내용을 먼저 저장해 주세요."); return; }
    if (entry.links.length) { setMessage("연결된 메뉴가 있습니다. 메뉴에서 옵션 연결을 해제한 후 삭제해 주세요."); return; }
    setMessage(""); setConfirmDelete(true);
  }
  async function remove() {
    if (!entry || busy) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/common-options", { method:"DELETE", headers:{"Content-Type":"application/json"}, body:JSON.stringify({id:entry.id}) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "옵션을 삭제하지 못했습니다.");
      setEntries(current=>current.filter(item=>item.id!==entry.id)); setSelected(null); setDraft(null); setConfirmDelete(false); setMessage("옵션을 삭제했습니다.");
      const latest = await fetch("/api/admin/common-options", { cache: "no-store" }).catch(() => null);
      if (latest?.ok) { const data = await latest.json().catch(() => null); if (data?.success && Array.isArray(data.options)) setEntries(data.options); }
    } catch (error) { setConfirmDelete(false); setMessage(error instanceof Error ? error.message : "옵션을 삭제하지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!draft || busy) return;
    if (document.querySelector('[data-translation-dirty="true"]')) { setMessage("저장하지 않은 번역을 먼저 저장해 주세요."); return; }
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/common-options", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.message || "저장하지 못했습니다.");
      const latest = await fetch("/api/admin/common-options", { cache: "no-store" }); const data = await latest.json();
      if (!latest.ok || !data.success) throw new Error("저장 후 목록을 불러오지 못했습니다.");
      const next = (data.options as Entry[]).find(item => item.id === result.id); if (!next) throw new Error("저장한 옵션을 찾지 못했습니다.");
      setEntries(data.options); setSelected(next.id); setDraft(draftOf(next)); setMessage("저장했습니다.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "저장하지 못했습니다."); } finally { setBusy(false); }
  }
  return <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(220px,300px)_minmax(0,1fr)]">
    <aside className="space-y-3 rounded-xl border bg-white p-3"><label className="block text-sm font-bold">옵션명 검색<input className={`${inputClass} mt-1`} value={search} onChange={event=>setSearch(event.target.value)} /></label><button className={buttonClass} type="button" onClick={()=>choose(null)}>옵션 등록</button><div className="max-h-[60vh] space-y-1 overflow-auto">{entries.filter(item=>`${item.managementName} ${item.title}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(item=><button key={item.id} type="button" onClick={()=>choose(item)} className={`block w-full rounded-lg p-3 text-left text-sm ${selected===item.id?"bg-blue-50":"hover:bg-slate-50"}`}><strong>{item.managementName}</strong><span className="block text-xs text-slate-500">{item.title} · 버튼 {item.options.length}개 · 메뉴 {item.links.length}개 · {item.active?"사용":"중지"}</span></button>)}</div></aside>
    <section className="min-w-0 space-y-4 rounded-xl border bg-white p-4">{message && <p role="status" className="text-sm text-slate-700">{message}</p>}{!draft?<p className="text-sm text-slate-500">옵션을 선택하거나 새로 등록하세요.</p>:<>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">{entry?.managementName ?? "새 옵션"}</h2>{entry && <button type="button" className="min-h-11 rounded-lg border border-red-600 bg-white px-3 text-sm text-red-600" onClick={requestDelete}>옵션 삭제</button>}</div>
      <p className="text-sm text-slate-600">연결 메뉴 {entry?.links.length ?? 0}개{entry?.links.length ? `: ${entry.links.map(link=>link.name).join(", ")}` : ""}</p>
      <div className="flex gap-2" role="tablist"><button role="tab" aria-selected={tab==="basic"} type="button" className={tab==="basic"?buttonClass:"min-h-11 rounded-lg bg-slate-100 px-3 text-sm font-bold"} onClick={()=>setTab("basic")}>기본 설정</button><button role="tab" aria-selected={tab==="translations"} type="button" disabled={!entry} className={tab==="translations"?buttonClass:"min-h-11 rounded-lg bg-slate-100 px-3 text-sm font-bold disabled:opacity-50"} onClick={()=>setTab("translations")}>외국어 번역</button></div>
      <div hidden={tab!=="basic"} className="space-y-3"><label className="block text-sm font-bold">옵션 관리명<input className={`${inputClass} mt-1`} maxLength={150} value={draft.managementName} onChange={event=>setDraft({...draft,managementName:event.target.value})}/></label><label className="block text-sm font-bold">고객 표시 제목<input className={`${inputClass} mt-1`} maxLength={150} value={draft.title} onChange={event=>setDraft({...draft,title:event.target.value})}/></label><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={draft.active} onChange={event=>setDraft({...draft,active:event.target.checked})}/>사용</label><label className="block text-sm font-bold">버튼 수량<select className={`${inputClass} mt-1`} value={draft.options.length} onChange={event=>{const count=Number(event.target.value);setDraft({...draft,defaultIndex:Math.min(draft.defaultIndex,count-1),options:Array.from({length:count},(_,index)=>draft.options[index] ?? {id:null,name:"",qrDescription:"",kitchenDescription:""})});}}>{[2,3,4].map(count=><option key={count} value={count}>{count}개</option>)}</select></label>
        {draft.options.map((option,index)=><section key={option.id ?? `new-${index}`} className="space-y-2 rounded-lg border p-3"><div className="flex items-center justify-between"><h3 className="font-bold">선택 {index+1}</h3><label className="text-sm"><input type="radio" name="default-option" checked={draft.defaultIndex===index} onChange={()=>setDraft({...draft,defaultIndex:index})}/> 기본값</label></div>{([{field:"name",label:"고객 표시 문구"},{field:"qrDescription",label:"QR 설명"},{field:"kitchenDescription",label:"주방 조리용 설명"}] as const).map(({field,label})=><label key={field} className="block text-sm">{label}<input className={`${inputClass} mt-1`} maxLength={field==="name"?150:300} value={option[field]} onChange={event=>setDraft({...draft,options:draft.options.map((item,i)=>i===index?{...item,[field]:event.target.value}:item)})}/></label>)}</section>)}
        <button type="button" className={buttonClass} disabled={busy || !dirty} onClick={()=>void save()}>옵션 저장</button></div>
      {entry && <div hidden={tab!=="translations"}><OptionTranslations key={`${entry.id}-${entry.expectedHash}`} entry={entry}/></div>}
    </>}</section>
    {confirmDelete && entry && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation"><section role="dialog" aria-modal="true" aria-labelledby="option-delete-title" className="w-full max-w-sm space-y-4 rounded-xl bg-white p-5 shadow-xl"><h2 id="option-delete-title" className="font-bold">선택한 옵션을 삭제하시겠습니까?</h2><p className="text-sm">옵션 관리명: {entry.managementName}</p><p className="text-sm">연결 메뉴: {entry.links.length}개</p><div className="flex justify-end gap-2"><button type="button" disabled={busy} className="min-h-11 rounded-lg border px-4 text-sm" onClick={()=>setConfirmDelete(false)}>취소</button><button type="button" disabled={busy} className="min-h-11 rounded-lg bg-red-600 px-4 text-sm text-white disabled:opacity-50" onClick={()=>void remove()}>삭제</button></div></section></div>}
  </div>;
}
