"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { readJsonResponse } from "@/lib/api-response";
import { QR_CONTENT_LOCALES, type QrContentLocale, type QrContentPosition, type QrContentScreen, type QrContentTranslations, type QrContentType } from "@/lib/qr-content-model";
import type { QrContentItemRecord } from "@/lib/qr-content";
import type { QrContentPreviewWebtoon } from "@/lib/qr-content-preview-model";

export type WebtoonChoice = QrContentPreviewWebtoon & {
  titles: Record<QrContentLocale, string>;
  publicEnabled: boolean;
};
type EditorDraft = { id?: string; revision?: number; type: QrContentType | null; translations: QrContentTranslations; webtoonId: string; noticeId: string };
type Props = {
  screen: QrContentScreen;
  position: QrContentPosition;
  initialItems: QrContentItemRecord[];
  initialWebtoons: WebtoonChoice[];
  initialError?: string;
  onItemsChange?: (items: QrContentItemRecord[], webtoons: WebtoonChoice[]) => void;
};

const blankTranslations = (): QrContentTranslations => Object.fromEntries(QR_CONTENT_LOCALES.map(locale => [locale, ""])) as QrContentTranslations;

function ItemTypeIcon({ type }: { type: QrContentType }) {
  return type === "webtoon" ? <svg aria-hidden="true" className="size-5 shrink-0 text-slate-600" fill="none" viewBox="0 0 24 24"><path d="M12 6.2c-2.1-1.5-5.2-2-8-1.2v13c2.8-.8 5.9-.3 8 1.2m0-13c2.1-1.5 5.2-2 8-1.2v13c-2.8-.8-5.9-.3-8 1.2m0-13v13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
    : <svg aria-hidden="true" className="size-5 shrink-0 text-slate-600" fill="none" viewBox="0 0 24 24"><path d="M6 3.8h8l4 4V20H6V3.8Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8"/><path d="M14 4v4h4M9 12h6m-6 3h6" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8"/></svg>;
}

function EditIcon() {
  return <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24"><path d="m14.5 5.5 4 4M4 20l4.3-.9L19 8.4a2.1 2.1 0 0 0-3-3L5.3 16.1 4 20Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8"/></svg>;
}

function DeleteIcon() {
  return <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="2"/></svg>;
}

export default function QrContentAreaManager({ screen, position, initialItems, initialWebtoons, initialError = "", onItemsChange }: Props) {
  const [items, setItems] = useState(initialItems);
  const [webtoons] = useState(initialWebtoons);
  const [notices, setNotices] = useState<Array<{ id: string; title: string }>>([]);
  const [draft, setDraft] = useState<EditorDraft | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => { if (!initialError) onItemsChange?.(items, webtoons); }, [initialError, items, onItemsChange, webtoons]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/qr-notices", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async response => { const data = await response.json(); if (!response.ok || !data.success || !Array.isArray(data.notices)) throw new Error(); setNotices(data.notices); })
      .catch(() => { if (!controller.signal.aborted) setMessage("안내문 목록을 불러오지 못했습니다."); });
    return () => controller.abort();
  }, []);

  const sectionTitle = position === "top" ? "상단 안내문" : "하단 안내문";
  const filteredWebtoons = useMemo(() => {
    const value = search.trim().toLocaleLowerCase();
    return value ? webtoons.filter(item => [item.titleKo, ...Object.values(item.titles)].some(title => title.toLocaleLowerCase().includes(value))) : webtoons;
  }, [search, webtoons]);

  const refresh = async () => {
    const query = new URLSearchParams({ screen, position });
    const response = await fetch(`/api/admin/qr-content?${query}`, { cache: "no-store", credentials: "same-origin" });
    const payload = await readJsonResponse(response, response.url, "안내 콘텐츠 목록 조회") as { success?: boolean; items?: QrContentItemRecord[]; message?: string };
    if (!response.ok || !payload.success || !payload.items) throw new Error(payload.message ?? "안내 콘텐츠 목록을 불러오지 못했습니다.");
    setItems(payload.items);
  };

  const startNew = () => {
    setMessage(""); setSearch(""); setDraft({ type: null, translations: blankTranslations(), webtoonId: "", noticeId: "" });
  };

  const edit = (item: QrContentItemRecord) => {
    if (item.type === "text") { setMessage("기존 직접 작성 안내문은 보존됩니다. 새 안내문 연결을 등록해 주세요."); return; }
    setMessage(""); setSearch("");
    setDraft({ id: item.id, revision: item.revision, type: item.type, translations: item.translations ?? blankTranslations(), webtoonId: item.webtoonId ?? "", noticeId: item.noticeId ?? "" });
  };

  const chooseType = (type: QrContentType) => setDraft(current => current ? {
    ...current,
    type,
    webtoonId: type === "webtoon" ? current.webtoonId : "",
    noticeId: type === "notice" ? current.noticeId : "",
  } : current);

  const save = async () => {
    if (!draft?.type) return;
    if (draft.type === "text") { setMessage("기존 직접 작성 안내문은 보존됩니다. 연결할 안내문을 선택해 주세요."); return; }
    if (draft.type === "webtoon" && !draft.webtoonId) { setMessage("연결할 웹툰을 선택해 주세요."); return; }
    if (draft.type === "notice" && !draft.noticeId) { setMessage("연결할 안내문을 선택해 주세요."); return; }
    setBusy(true); setMessage("");
    try {
      const contentFields = draft.type === "notice" ? { noticeId: draft.noticeId } : { webtoonId: draft.webtoonId };
      const body = draft.id
        ? { revision: draft.revision, type: draft.type, ...contentFields }
        : { screen, position, type: draft.type, ...contentFields };
      const response = await fetch(draft.id ? `/api/admin/qr-content/${draft.id}` : "/api/admin/qr-content", {
        method: draft.id ? "PATCH" : "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const payload = await readJsonResponse(response, response.url, "안내 콘텐츠 저장") as { success?: boolean; message?: string };
      if (response.status === 409) await refresh().catch(() => undefined);
      if (!response.ok || !payload.success) throw new Error(payload.message ?? "안내 콘텐츠를 저장하지 못했습니다.");
      setDraft(null);
      await refresh();
      setMessage("안내 콘텐츠를 저장했습니다.");
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "안내 콘텐츠를 저장하지 못했습니다."); }
    finally { setBusy(false); }
  };

  const toggle = async (item: QrContentItemRecord) => {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/admin/qr-content/${item.id}`, {
        method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: item.revision, isActive: !item.isActive }),
      });
      const payload = await readJsonResponse(response, response.url, "안내 콘텐츠 표시 변경") as { success?: boolean; message?: string };
      if (response.status === 409) await refresh().catch(() => undefined);
      if (!response.ok || !payload.success) throw new Error(payload.message ?? "표시 상태를 변경하지 못했습니다.");
      await refresh();
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "표시 상태를 변경하지 못했습니다."); }
    finally { setBusy(false); }
  };

  const remove = async (item: QrContentItemRecord): Promise<boolean> => {
    const label = item.type === "webtoon" ? webtoons.find(toon => toon.id === item.webtoonId)?.titleKo ?? "TDK 웹툰 연결" : item.type === "notice" ? notices.find(notice => notice.id === item.noticeId)?.title ?? "안내문" : item.translations?.ko ?? "안내문";
    if (!window.confirm(`'${label}' 연결을 삭제할까요? 원본 콘텐츠는 삭제되지 않습니다.`)) return false;
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/admin/qr-content/${item.id}?revision=${item.revision}`, { method: "DELETE", credentials: "same-origin" });
      const payload = await readJsonResponse(response, response.url, "안내 콘텐츠 삭제") as { success?: boolean; message?: string };
      if (response.status === 409) await refresh().catch(() => undefined);
      if (!response.ok || !payload.success) throw new Error(payload.message ?? "안내 콘텐츠를 삭제하지 못했습니다.");
      setItems(current => current.filter(value => value.id !== item.id));
      setMessage(item.type === "webtoon" ? "웹툰 연결을 해제했습니다. 웹툰 원본은 유지됩니다." : "안내 콘텐츠를 삭제했습니다.");
      await refresh().catch(() => undefined);
      return true;
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "안내 콘텐츠를 삭제하지 못했습니다."); return false; }
    finally { setBusy(false); }
  };

  const reorder = async (fromId: string, toIndex: number) => {
    const fromIndex = items.findIndex(item => item.id === fromId);
    if (busy || fromIndex < 0 || toIndex < 0 || toIndex >= items.length || fromIndex === toIndex) return;
    const previous = items;
    const next = [...items];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setItems(next); setBusy(true); setMessage("");
    let staleConflict = false;
    try {
      const response = await fetch("/api/admin/qr-content", {
        method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ screen, position, items: next.map(item => ({ id: item.id, revision: item.revision })) }),
      });
      const payload = await readJsonResponse(response, response.url, "안내 콘텐츠 순서 저장") as { success?: boolean; items?: QrContentItemRecord[]; message?: string };
      if (response.status === 409) { staleConflict = true; await refresh().catch(() => undefined); }
      if (!response.ok || !payload.success || !payload.items) throw new Error(payload.message ?? "순서를 저장하지 못했습니다.");
      setItems(payload.items);
    } catch (reason) { if (!staleConflict) setItems(previous); setMessage(reason instanceof Error ? reason.message : "순서를 저장하지 못했습니다."); }
    finally { setBusy(false); }
  };

  const selectedWebtoon = webtoons.find(item => item.id === draft?.webtoonId);

  return <section className="rounded-xl border border-slate-200 bg-white">
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <h2 className="text-base font-extrabold text-slate-900">{sectionTitle}</h2>
      <button className="min-h-10 rounded-lg bg-blue-700 px-4 text-sm font-bold text-white disabled:opacity-50" disabled={busy || Boolean(initialError)} onClick={startNew} type="button">+ 등록</button>
    </div>
    {initialError && <div className="mx-4 mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
      <p>{initialError}</p><button className="mt-2 rounded-lg border border-red-300 px-3 py-1.5 font-semibold" onClick={() => window.location.reload()} type="button">새로고침</button>
    </div>}
    {message && !draft && <p className={`mx-4 mb-3 rounded-lg p-3 text-sm ${message.includes("못") || message.includes("확인") || message.includes("입력") || message.includes("변경되었습니다") ? "bg-red-50 text-red-700" : "bg-slate-50 text-slate-700"}`} role="status">{message}</p>}
    {items.length ? <ol className="divide-y divide-slate-200 border-t border-slate-200">
      {items.map((item, index) => {
        const webtoon = item.type === "webtoon" ? webtoons.find(value => value.id === item.webtoonId) : undefined;
        const label = item.type === "webtoon" ? webtoon?.titleKo ?? "연결 웹툰을 찾을 수 없습니다." : item.type === "notice" ? notices.find(notice => notice.id === item.noticeId)?.title ?? "연결 안내문을 찾을 수 없습니다." : item.translations?.ko ?? "안내문 내용을 확인해 주세요.";
        return <li key={item.id} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); const fromId = event.dataTransfer.getData("text/plain"); if (fromId) void reorder(fromId, index); }} className="flex min-h-[64px] flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:flex-nowrap sm:px-4">
          <button aria-label={`${label} 순서 이동`} className="min-h-10 min-w-10 touch-none cursor-grab rounded-md text-xl text-slate-400 hover:bg-slate-100 active:cursor-grabbing disabled:cursor-default" disabled={busy} draggable={!busy} onDragStart={event => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", item.id); }} onDragEnd={() => undefined} type="button">⠿</button>
          <ItemTypeIcon type={item.type} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-800" title={label}>{label}</p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:ml-0 sm:gap-2">
            <button aria-checked={item.isActive} aria-label={`${label} 표시`} className={`relative h-7 w-12 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50 ${item.isActive ? "bg-green-600" : "bg-slate-300"}`} disabled={busy} onClick={() => void toggle(item)} role="switch" type="button"><span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${item.isActive ? "translate-x-5" : ""}`} /></button>
            <button aria-label={`${label} 수정`} className="flex min-h-10 min-w-10 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-50" disabled={busy} onClick={() => edit(item)} title="수정" type="button"><EditIcon /></button>
            <button aria-label={`${label} 삭제`} className="flex min-h-10 min-w-10 items-center justify-center rounded-md text-red-600 hover:bg-red-50 disabled:opacity-50" disabled={busy} onClick={() => void remove(item)} title="삭제" type="button"><DeleteIcon /></button>
            <div className="flex flex-col sm:hidden">
              <button aria-label="위로 이동" className="min-h-6 min-w-8 text-slate-500 disabled:opacity-30" disabled={busy || index === 0} onClick={() => void reorder(item.id, index - 1)} type="button">↑</button>
              <button aria-label="아래로 이동" className="min-h-6 min-w-8 text-slate-500 disabled:opacity-30" disabled={busy || index === items.length - 1} onClick={() => void reorder(item.id, index + 1)} type="button">↓</button>
            </div>
          </div>
        </li>;
      })}
    </ol> : !initialError && <p className="border-t border-slate-200 px-4 py-5 text-sm text-slate-500">등록된 안내 콘텐츠가 없습니다.</p>}

    {draft && <div aria-label={`${sectionTitle} 편집`} aria-modal="true" className="fixed inset-0 z-[90] overflow-y-auto bg-slate-950/50 p-3 sm:flex sm:items-center sm:justify-center" role="dialog">
      <div className="mx-auto flex max-h-[95dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-5">
          <h3 className="text-lg font-extrabold text-slate-900">{draft.id ? "안내 콘텐츠 수정" : "안내 콘텐츠 등록"}</h3>
          <button aria-label="편집 닫기" className="min-h-10 min-w-10 rounded-md text-xl text-slate-600 hover:bg-slate-100" disabled={busy} onClick={() => setDraft(null)} type="button">×</button>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto p-4 sm:p-5">
          {message && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{message}</p>}
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-2 text-sm font-semibold text-slate-700">안내 유형</legend>
            {([ ["notice", "안내문 연결"], ["webtoon", "TDK 웹툰 연결"] ] as const).map(([type, labelText]) => <button aria-pressed={draft.type === type} className={`min-h-10 rounded-lg border px-4 text-sm font-semibold ${draft.type === type ? "border-blue-700 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-700"}`} disabled={busy} key={type} onClick={() => chooseType(type)} type="button">{labelText}</button>)}
          </fieldset>

          {draft.type === "text" && <p className="text-sm text-slate-600">기존 직접 작성 내용은 보존됩니다. 새 연결 대상을 선택하면 해당 내용이 교체됩니다.</p>}
          {draft.type === "notice" && <div className="space-y-3">
            <label className="block text-sm font-semibold">안내문 검색<input className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" onChange={event => setSearch(event.target.value)} placeholder="안내문 제목 검색" value={search} /></label>
            <label className="block text-sm font-semibold">연결 안내문<select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3" onChange={event => setDraft(value => value ? { ...value, noticeId: event.target.value } : value)} value={draft.noticeId}><option value="">안내문 선택</option>{notices.filter(notice => notice.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).map(notice => <option key={notice.id} value={notice.id}>{notice.title}</option>)}</select></label>
          </div>}

          {draft.type === "webtoon" && <div className="space-y-3">
            <label className="block text-sm font-semibold text-slate-700">웹툰 검색<input className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" onChange={event => setSearch(event.target.value)} placeholder="웹툰 제목 검색" value={search} /></label>
            <label className="block text-sm font-semibold text-slate-700">연결 웹툰<select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" onChange={event => setDraft(value => value ? { ...value, webtoonId: event.target.value } : value)} value={draft.webtoonId}><option value="">웹툰 선택</option>{filteredWebtoons.map(webtoon => <option key={webtoon.id} value={webtoon.id}>{webtoon.titleKo}{webtoon.qrEnabled ? "" : " · QR 표시 OFF"}</option>)}</select></label>
            {selectedWebtoon && <div className="flex items-center gap-3 rounded-lg bg-slate-50 p-3">
              {selectedWebtoon.thumbnailUrl ? <Image alt={`${selectedWebtoon.titleKo} 대표 이미지`} className="h-16 w-24 shrink-0 object-cover" height={64} src={selectedWebtoon.thumbnailUrl} unoptimized width={96} /> : <div className="flex h-16 w-24 shrink-0 items-center justify-center bg-slate-200 text-xs text-slate-500">이미지 없음</div>}
              <div className="min-w-0"><p className="break-words text-sm font-bold text-slate-800">{selectedWebtoon.titleKo}</p><p className={`mt-1 text-xs font-semibold ${selectedWebtoon.qrEnabled ? "text-green-700" : "text-slate-500"}`}>QR 표시 {selectedWebtoon.qrEnabled ? "ON" : "OFF"}</p></div>
            </div>}
            {!filteredWebtoons.length && <p className="text-sm text-slate-500">검색 결과가 없습니다.</p>}
            {draft.id && <button className="min-h-10 rounded-lg bg-red-50 px-3 text-sm font-semibold text-red-700" disabled={busy} onClick={() => { const existing = items.find(item => item.id === draft.id); if (existing) void remove(existing).then(removed => { if (removed) setDraft(null); }); }} type="button">웹툰 연결 해제</button>}
          </div>}
        </div>
        <div className="sticky bottom-0 flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-white p-3 sm:px-5">
          <button className="min-h-11 rounded-lg bg-slate-100 px-4 text-sm font-semibold text-slate-700" disabled={busy} onClick={() => setDraft(null)} type="button">취소</button>
          <button className="min-h-11 rounded-lg bg-blue-700 px-5 text-sm font-bold text-white disabled:opacity-50" disabled={busy || !draft.type} onClick={() => void save()} type="button">{busy ? "저장 중…" : "저장"}</button>
        </div>
      </div>
    </div>}
  </section>;
}
