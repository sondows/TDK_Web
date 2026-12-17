"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { readJsonResponse } from "@/lib/api-response";
import WebtoonAdminImage from "./WebtoonAdminImage";

type Row = { id: string; titleKo: string; thumbnailUrl: string | null; qrEnabled: boolean; publicEnabled: boolean; revision: number };
type Settings = { titleKo: string; columns: 1 | 2; revision: number; translations: Record<string, { text: string; sourceHash: string | null }> };
type Drag = { from: number; to: number; pointerId: number; startY: number; active: boolean };
function brandedSettings(settings: Settings): Settings {
  return settings.titleKo === "웹툰 이야기" || settings.titleKo === "매장웹툰"
    ? { ...settings, titleKo: "TDK 웹툰" }
    : settings;
}
function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items]; const [item] = next.splice(from, 1); next.splice(to, 0, item); return next;
}
export default function WebtoonAdminList({ initialItems, initialSettings, initialError = "" }: { initialItems: Row[]; initialSettings: Settings | null; initialError?: string }) {
  const router = useRouter();
  const [items, setItems] = useState<Row[]>(initialItems); const [error, setError] = useState(initialError); const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(initialSettings ? brandedSettings(initialSettings) : null);
  const [dragTarget, setDragTarget] = useState<number | null>(null); const drag = useRef<Drag | null>(null);
  const reload = useCallback(async () => {
    const path = "/api/admin/webtoons"; const response = await fetch(path, { cache: "no-store" });
    const data = await readJsonResponse<{ message?: string; webtoons: Row[]; settings: Settings }>(response, path, "webtoon-list");
    if (!response.ok) throw new Error(data.message || "목록을 불러오지 못했습니다."); setItems(data.webtoons); setSettings(brandedSettings(data.settings));
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void reload().catch(cause => setError(cause.message)); }, 0); return () => window.clearTimeout(timer); }, [reload]);
  const reorder = async (from: number, to: number) => {
    if (busy || from === to) return;
    const previous = items; const next = moveItem(previous, from, to);
    setItems(next); setBusy(true); setError("");
    try {
      const path = "/api/admin/webtoons"; const response = await fetch(path, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: next.map(({ id, revision }) => ({ id, revision })) }) });
      const data = await readJsonResponse<{ message?: string; webtoons: Row[] }>(response, path, "webtoon-order", "PATCH");
      if (!response.ok) throw new Error(data.message || "순서를 저장하지 못했습니다."); setItems(data.webtoons);
    } catch (cause) { setItems(previous); setError(cause instanceof Error ? cause.message : "순서를 저장하지 못했습니다."); } finally { setBusy(false); }
  };
  const toggle = async (row: Row, field: "qrEnabled" | "publicEnabled") => {
    if (busy) return; setBusy(true); setError(""); setItems(current => current.map(item => item.id === row.id ? { ...item, [field]: !row[field] } : item));
    try {
      const path = `/api/admin/webtoons/${row.id}/visibility`; const response = await fetch(path, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ field, enabled: !row[field], revision: row.revision }) });
      const data = await readJsonResponse<{ message?: string; revision: number }>(response, path, "webtoon-visibility", "PATCH");
      if (!response.ok) throw new Error(data.message || "표시 상태를 저장하지 못했습니다."); setItems(current => current.map(item => item.id === row.id ? { ...item, revision: data.revision } : item));
    } catch (cause) { setItems(current => current.map(item => item.id === row.id ? { ...item, [field]: row[field] } : item)); setError(cause instanceof Error ? cause.message : "표시 상태를 저장하지 못했습니다."); } finally { setBusy(false); }
  };
  const create = async () => {
    if (!busy) router.push("/tdkadm/webtoons/new");
  };
  const saveSettings = async () => {
    if (!settings || busy) return;
    setBusy(true); setError("");
    try {
      const path = "/api/admin/webtoons/settings";
      const response = await fetch(path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) });
      const data = await readJsonResponse<{ message?: string; revision: number }>(response, path, "webtoon-settings", "PUT");
      if (!response.ok) throw new Error(data.message || "목록 설정을 저장하지 못했습니다.");
      setSettings(current => current && { ...current, revision: data.revision });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "목록 설정을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  };
  return <main className="mx-auto max-w-5xl p-4 sm:p-6">
    <header className="mb-5 flex items-center justify-between gap-3"><h1 className="text-2xl font-bold">TDK 웹툰 관리</h1><button className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={busy} onClick={() => void create()} type="button">+ TDK 웹툰 등록</button></header>
    {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
    {settings && <div className="mb-4 flex flex-wrap items-center gap-2 text-sm"><label className="font-semibold" htmlFor="webtoon-list-title">고객 표시 제목</label><input id="webtoon-list-title" className="min-w-32 flex-1 rounded border px-2 py-1.5" value={settings.titleKo} onChange={event => setSettings({ ...settings, titleKo: event.target.value })} /><select aria-label="고객 웹툰 열 수" className="rounded border px-2 py-1.5" value={settings.columns} onChange={event => setSettings({ ...settings, columns: Number(event.target.value) as 1 | 2 })}><option value={1}>1열</option><option value={2}>2열</option></select><button className="rounded border px-3 py-1.5" disabled={busy} onClick={() => void saveSettings()} type="button">저장</button></div>}
    <div className="overflow-x-auto"><div className="min-w-[500px]">
      <div aria-hidden="true" className="grid grid-cols-[32px_80px_minmax(0,1fr)_72px_76px_56px] items-center gap-2 border-b border-slate-200 px-1 pb-2 text-center text-xs font-semibold text-slate-500"><span /><span /><span /><span>QR 표시</span><span>외부 공개</span><span /></div>
      <ol>{items.map((row, index) => <li className={`grid min-h-16 grid-cols-[32px_80px_minmax(0,1fr)_72px_76px_56px] items-center gap-2 border-b border-slate-200 px-1 ${dragTarget === index ? "border-t-2 border-t-blue-600 bg-blue-50" : ""}`} data-webtoon-index={index} key={row.id}>
        <button aria-label={`${row.titleKo} 순서 이동`} className="touch-none cursor-grab select-none text-xl text-slate-400 active:cursor-grabbing disabled:opacity-40" disabled={busy} type="button"
          onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { from: index, to: index, pointerId: event.pointerId, startY: event.clientY, active: false }; }}
          onPointerMove={event => { const current = drag.current; if (!current || current.pointerId !== event.pointerId) return; if (Math.abs(event.clientY - current.startY) > 4) current.active = true; if (!current.active) return; const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-webtoon-index]"); if (target) { current.to = Number(target.dataset.webtoonIndex); setDragTarget(current.to); } }}
          onPointerUp={event => { const current = drag.current; if (current && current.pointerId === event.pointerId && current.active) void reorder(current.from, current.to); drag.current = null; setDragTarget(null); }}
          onPointerCancel={() => { drag.current = null; setDragTarget(null); }}>⠿</button>
        {row.thumbnailUrl ? <WebtoonAdminImage key={row.thumbnailUrl} alt={`${row.titleKo} 대표 이미지`} className="h-[50px] w-[80px] object-cover" src={row.thumbnailUrl} /> : <span aria-label="대표 이미지 없음" className="grid h-[50px] w-[80px] place-items-center bg-slate-100 text-slate-400"><svg aria-hidden="true" width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 18 6-6 3 3 3-4 4 7"/></svg></span>}
        <span className="min-w-0 truncate font-semibold">{row.titleKo}</span>
        {(["qrEnabled", "publicEnabled"] as const).map(field => <span className="flex justify-center" key={field}><button aria-label={`${row.titleKo} ${field === "qrEnabled" ? "QR 표시" : "외부 공개"}`} aria-checked={row[field]} className={`relative h-6 w-11 rounded-full transition-colors disabled:opacity-50 ${row[field] ? "bg-green-600" : "bg-slate-300"}`} disabled={busy} onClick={() => void toggle(row, field)} role="switch" type="button"><span className={`absolute left-0 top-1 block size-4 rounded-full bg-white transition-transform ${row[field] ? "translate-x-6" : "translate-x-1"}`} /></button></span>)}
        <Link className="rounded border border-slate-300 px-2 py-1.5 text-center text-sm hover:bg-slate-50" href={`/tdkadm/webtoons/${row.id}`}>수정</Link>
      </li>)}</ol>
      {!items.length && <p className="py-8 text-center text-sm text-slate-500">등록된 웹툰이 없습니다.</p>}
    </div></div>
  </main>;
}
