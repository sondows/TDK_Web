"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { FOOD_DETAIL_KEYS, parseKnowledgeInput, type KnowledgeInput, type KnowledgeKind } from "@/lib/ai-knowledge-model";
import { knowledgeDraft, type KnowledgeEntry as Entry, type KnowledgeMenu as Menu } from "@/lib/ai-knowledge-ui";
import { readJsonResponse } from "@/lib/api-response";
import type { BusinessHours } from "@/lib/qr-business-hours";

type Data = { entries: Entry[]; localizationAvailable?: boolean; menuOptions: Menu[]; store: { name: string; phone: string; address: string }; hours: { weekly: BusinessHours[] } };
type Payload = Partial<Data> & { success?: boolean; message?: string; entryId?: number };
const endpoint = "/api/admin/ai/knowledge";
const inputClass = "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base";
const buttonClass = "min-h-11 rounded-lg bg-blue-700 px-5 font-bold text-white disabled:opacity-50";
const detailLabels: Record<(typeof FOOD_DETAIL_KEYS)[number], string> = { features:"음식 특징", taste:"맛", spiciness:"매운맛", ingredients:"재료", composition:"구성", recommendedFor:"추천 대상", pairings:"추천 조합", serving:"식사 방법", allergyNotes:"알레르기 정보", other:"기타" };

export default function KnowledgeManager({ kind }: { kind: KnowledgeKind }) {
  const [data, setData] = useState<Data | null>(null);
  const [draft, setDraft] = useState<KnowledgeInput | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [baseline, setBaseline] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const lock = useRef(false);

  const select = useCallback((entry?: Entry, menu?: Menu) => {
    const next = knowledgeDraft(kind, entry, menu);
    setEditing(entry ?? null); setDraft(next); setBaseline(JSON.stringify(next)); setError(""); setMessage("");
  }, [kind]);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch(endpoint, { cache:"no-store" });
      const result = await readJsonResponse(response, response.url, "안내 정보") as Payload;
      if (!response.ok || !result.success) throw new Error(result.message || "안내 정보를 불러오지 못했습니다.");
      const next = result as Data;
      setData(next);
      if (kind !== "FOOD") select(next.entries.find(item => item.kind === kind));
      else if (next.menuOptions.length) {
        const menu = next.menuOptions[0];
        if (menu) select(next.entries.find(item => item.kind === kind && item.menuId === menu.menuId), menu);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "안내 정보를 불러오지 못했습니다."); }
    finally { setLoading(false); }
  }, [kind, select]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  const entries = (data?.entries ?? []).filter(item => item.kind === kind);
  function changeSelection(entry?: Entry, menu?: Menu) {
    if (lock.current) return;
    if (draft && JSON.stringify(draft) !== baseline && !window.confirm("저장하지 않은 내용이 있습니다. 다른 항목으로 이동할까요?")) return;
    select(entry, menu);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || lock.current) return;
    const validated = parseKnowledgeInput(draft);
    if (!validated) { setError("내용과 글자 수를 확인해 주세요."); return; }
    lock.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(endpoint, { method:"POST", headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({ entry:validated, entryId:editing?.entryId ?? null, revision:editing?.revision ?? null }) });
      const result = await readJsonResponse(response, response.url, "안내 저장") as Payload;
      if (!response.ok || !result.success || !result.entryId) {
        throw new Error(response.status === 409 ? "다른 관리자가 변경했습니다. 입력 내용을 복사한 뒤 새로고침해 주세요." : result.message || "저장하지 못했습니다.");
      }
      const saved: Entry = { ...validated, entryId:result.entryId, revision:editing ? editing.revision + 1 : 0, localizationSources: editing?.localizationSources,
        createdByStaffId:editing?.createdByStaffId ?? 0, updatedByStaffId:editing?.updatedByStaffId ?? 0 };
      setData(current => current ? { ...current, entries:[...current.entries.filter(item => item.entryId !== saved.entryId), saved] } : current);
      setEditing(saved); setDraft(validated); setBaseline(JSON.stringify(validated)); setMessage("저장했습니다.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "저장하지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }

  return <section data-information-dirty={draft && JSON.stringify(draft)!==baseline ? "true" : undefined} className="min-w-0 space-y-4">
    {kind === "GUIDE" && <p className="text-sm text-slate-600">라면사리, 육수 보충 등 공통 음식 안내도 이곳에서 관리합니다. 사용하지 않는 안내는 OFF로 보관합니다.</p>}
    {kind === "STORE" && data && <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
      <h2 className="mb-2 font-bold">기존 매장 정보</h2><div className="grid gap-1 sm:grid-cols-2"><p>매장명: {data.store.name || "미등록"}</p><p>전화: {data.store.phone || "미등록"}</p><p className="break-words">주소: {data.store.address || "미등록"}</p></div>
      <details className="mt-2"><summary className="cursor-pointer font-semibold">기본 영업시간</summary><ul className="mt-1">{data.hours.weekly.map((hours, index) => <li key={index}>{["일", "월", "화", "수", "목", "금", "토"][index]}: {hours.closed ? "휴무" : hours.allDay ? "24시간" : hours.openTime && hours.closeTime ? `${hours.openTime}~${hours.closeTime}${hours.breakStart && hours.breakEnd ? ` · 휴식 ${hours.breakStart}~${hours.breakEnd}` : ""}` : "미설정"}</li>)}</ul></details>
    </section>}
    {loading && <p className="text-sm">불러오는 중입니다.</p>}
    {!loading && data && kind === "FOOD" && <label className="block text-sm font-semibold">메뉴 선택
      <select className={`${inputClass} mt-1`} value={draft?.menuId ?? ""} disabled={busy} onChange={event => { const menu = data.menuOptions.find(item => item.menuId === Number(event.target.value)); if (menu) changeSelection(entries.find(item => item.menuId === menu.menuId), menu); }}>
        {data.menuOptions.map(menu => <option key={menu.menuId} value={menu.menuId}>{menu.name}{menu.isActive ? "" : " · 판매 중지"}{menu.isQrVisible ? "" : " · QR 숨김"}</option>)}
      </select></label>}
    {!loading && data && kind !== "FOOD" && entries.length > 0 && <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">{kind === "FAQ" ? "질문 목록" : "기존 안내"}</h2><button type="button" disabled={busy} onClick={() => changeSelection()} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-bold">{kind === "FAQ" ? "질문 추가" : "안내 추가"}</button></div>
      <div className="flex max-h-44 flex-col gap-1 overflow-y-auto">{entries.map(entry => <button key={entry.entryId} type="button" disabled={busy} onClick={() => changeSelection(entry)} aria-pressed={editing?.entryId === entry.entryId} className={`min-w-0 rounded-lg border px-3 py-2 text-left text-sm ${editing?.entryId === entry.entryId ? "border-blue-600 bg-blue-50" : "border-slate-200 bg-white"}`}><span className="block truncate font-semibold">{kind === "FAQ" ? entry.title : entry.content || entry.title}</span>{kind === "FAQ" && <span className="block truncate text-slate-600">{entry.content}</span>}</button>)}</div>
    </div>}
    {!loading && data && kind === "FOOD" && !data.menuOptions.length && <p className="text-sm">등록된 메뉴가 없습니다.</p>}
    {draft && <form className="min-w-0" onSubmit={event => void save(event)}><fieldset disabled={busy} className="min-w-0 space-y-3">
      {kind === "FAQ" && <label className="block text-sm font-semibold">질문<input className={`${inputClass} mt-1`} required maxLength={200} value={draft.title} onChange={event => setDraft({ ...draft, title:event.target.value })} /></label>}
      <label className="block text-sm font-semibold">{kind === "FAQ" ? "답변" : kind === "FOOD" ? "음식 안내" : kind === "STORE" ? "추가 매장 정보" : "이용 안내"}<textarea className={`${inputClass} mt-1 min-h-48 resize-y`} required={kind !== "FOOD"} maxLength={10000} value={draft.content} onChange={event => setDraft({ ...draft, content:event.target.value })} /></label>
      {kind === "FOOD" && draft.foodDetails && <div className="text-sm text-slate-600"><p>알레르기: {draft.foodDetails.allergyStatus === "CONFIRMED" ? `관리자 확인 · ${draft.foodDetails.allergyNotes}` : "미확인"}</p>{FOOD_DETAIL_KEYS.filter(key => key !== "allergyNotes" && draft.foodDetails?.[key]).length > 0 && <details className="mt-1"><summary className="cursor-pointer">기존 음식 상세 정보</summary>{FOOD_DETAIL_KEYS.filter(key => key !== "allergyNotes" && draft.foodDetails?.[key]).map(key => <p className="whitespace-pre-wrap break-words" key={key}>{detailLabels[key]}: {draft.foodDetails?.[key]}</p>)}</details>}</div>}
      <div className="flex flex-wrap items-center justify-between gap-3"><label className="flex min-h-11 items-center gap-2 text-sm font-bold"><span>사용</span><input className="peer sr-only" type="checkbox" role="switch" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled:event.target.checked })} /><span aria-hidden="true" className={`flex h-[34px] w-[76px] items-center justify-between rounded-full p-1 text-xs font-extrabold text-white transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 ${draft.enabled ? "bg-blue-600" : "flex-row-reverse bg-slate-400"}`}><span>{draft.enabled ? "ON" : "OFF"}</span><span className="size-[26px] rounded-full bg-white" /></span></label><button className={buttonClass} disabled={busy} type="submit">{busy ? "저장 중…" : "저장"}</button></div>
    </fieldset></form>}
    {error && <p role="alert" className="break-words text-sm text-red-700">{error}</p>}{message && <p role="status" className="text-sm text-green-700">{message}</p>}
  </section>;
}
