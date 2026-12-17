"use client";
import { readJsonResponse } from "@/lib/api-response";

import { useState } from "react";
import Image from "next/image";
import QrNoticeTranslationEditor from "./QrNoticeTranslationEditor";
import type { QrNoticeBlock } from "@/lib/qr-notice-model";

export type QrNoticeAdminItem = { id: string; title: string; blocks: QrNoticeBlock[]; isActive: boolean; sortOrder: number; updatedAt: string };
type Draft = { id: string | null; title: string; blocks: QrNoticeBlock[]; isActive: boolean };

const newTextBlock = (style: "paragraph" | "heading" | "bullet" = "paragraph"): QrNoticeBlock => ({ id: crypto.randomUUID(), type: "text", text: "", style, bold: false, highlight: false });

export default function QrNoticeManagementClient({ initialNotices, initialError }: { initialNotices: QrNoticeAdminItem[]; initialError: string }) {
  const [notices, setNotices] = useState(initialNotices);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [translationId, setTranslationId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(initialError);

  const discardDraft = () => {
    if (draft) {
      const assetIds = draft.blocks.flatMap(block => block.type === "image" ? [block.assetId] : []);
      if (assetIds.length) void fetch("/api/admin/qr-notices/images", { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetIds }) }).catch(() => undefined);
    }
    setDraft(null);
  };
  const startNew = () => { discardDraft(); setMessage(""); setDraft({ id: null, title: "", blocks: [newTextBlock()], isActive: true }); };
  const edit = (notice: QrNoticeAdminItem) => { discardDraft(); setMessage(""); setDraft({ id: notice.id, title: notice.title, blocks: notice.blocks, isActive: notice.isActive }); };
  const setBlocks = (update: (blocks: QrNoticeBlock[]) => QrNoticeBlock[]) => setDraft(current => current ? { ...current, blocks: update(current.blocks) } : current);

  const uploadImages = async (files: FileList | null) => {
    if (!files?.length) return;
    if ((draft?.blocks.length ?? 0) + files.length > 120) { setMessage("안내문은 텍스트와 이미지를 합쳐 120개까지 추가할 수 있습니다."); return; }
    setBusy(true); setMessage("");
    const uploaded: QrNoticeBlock[] = [];
    try {
      for (const file of Array.from(files)) {
        const form = new FormData(); form.set("file", file);
        const response = await fetch("/api/admin/qr-notices/images", { method: "POST", body: form, credentials: "same-origin" });
        const payload = await readJsonResponse(response, response.url, "API request") as { success?: boolean; assetId?: string; message?: string };
        if (!response.ok || !payload.success || !payload.assetId) throw new Error(payload.message ?? "이미지를 업로드하지 못했습니다.");
        uploaded.push({ id: crypto.randomUUID(), type: "image", assetId: payload.assetId });
      }
      setBlocks(current => [...current, ...uploaded]);
    } catch (error) {
      const assetIds = uploaded.flatMap(block => block.type === "image" ? [block.assetId] : []);
      if (assetIds.length) void fetch("/api/admin/qr-notices/images", { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetIds }) }).catch(() => undefined);
      setMessage(error instanceof Error ? error.message : "이미지를 업로드하지 못했습니다.");
    }
    finally { setBusy(false); }
  };

  const save = async () => {
    if (!draft) return;
    const title = draft.title.trim();
    if (!title) { setMessage("안내문 제목을 입력해 주세요."); return; }
    if (title.length > 100) { setMessage("안내문 제목은 100자 이내로 입력해 주세요."); return; }
    setBusy(true); setMessage("");
    try {
      const response = await fetch(draft.id ? `/api/admin/qr-notices/${draft.id}` : "/api/admin/qr-notices", {
        method: draft.id ? "PATCH" : "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, blocks: draft.blocks }),
      });
      const payload = await readJsonResponse(response, response.url, "API request") as { success?: boolean; notice?: QrNoticeAdminItem | null; message?: string };
      if (!response.ok || !payload.success || !payload.notice) throw new Error(payload.message ?? "안내문을 저장하지 못했습니다.");
      setNotices(current => {
        const found = current.some(item => item.id === payload.notice!.id);
        return found ? current.map(item => item.id === payload.notice!.id ? payload.notice! : item) : [...current, payload.notice!].sort((a, b) => a.sortOrder - b.sortOrder);
      });
      setDraft(null);
      setMessage("안내문을 저장했습니다.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "안내문을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  };

  const remove = async (notice: QrNoticeAdminItem) => {
    if (!window.confirm(`'${notice.title}' 안내문을 삭제할까요?`)) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/admin/qr-notices/${notice.id}`, { method: "DELETE", credentials: "same-origin" });
      const payload = await readJsonResponse(response, response.url, "API request") as { success?: boolean; notices?: QrNoticeAdminItem[]; message?: string };
      if (!response.ok || !payload.success || !payload.notices) throw new Error(payload.message ?? "안내문을 삭제하지 못했습니다.");
      setNotices(payload.notices);
      if (draft?.id === notice.id) setDraft(null);
      setMessage("안내문을 삭제했습니다.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "안내문을 삭제하지 못했습니다."); }
    finally { setBusy(false); }
  };

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-3"><input aria-label="안내문 제목 및 내용 검색" className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 px-3" onChange={event => setQuery(event.target.value)} placeholder="제목 또는 내용 검색" value={query} /><button className="min-h-11 rounded-xl bg-blue-700 px-4 font-bold text-white" disabled={busy} onClick={startNew} type="button">+ 안내문 추가</button></div>
    {message && <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-700" role="status">{message}</p>}
    <ul>{notices.filter(notice => [notice.title, ...notice.blocks.map(block => block.type === "text" ? block.text : "")].join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(notice => <li className="flex min-h-[50px] items-center gap-2 border-b border-slate-200" key={notice.id}>
      <span className="min-w-0 flex-1 truncate font-semibold">{notice.title}</span>
      <button className="min-h-10 shrink-0 px-2 text-sm font-semibold text-blue-700" disabled={busy} onClick={() => { discardDraft(); setTranslationId(notice.id); }} type="button">외국어 등록</button>
      <button aria-label="안내문 수정" className="grid size-10 shrink-0 place-items-center text-slate-700" disabled={busy} onClick={() => edit(notice)} title="수정" type="button"><svg aria-hidden="true" fill="none" height="20" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="20"><path d="m4 20 4-.8L20 7l-3-3L4.8 16zM14 7l3 3" /></svg></button>
      <button aria-label="안내문 삭제" className="grid size-10 shrink-0 place-items-center text-red-600" disabled={busy} onClick={() => void remove(notice)} title="삭제" type="button"><svg aria-hidden="true" fill="none" height="20" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="20"><path d="M5 5l14 14M19 5 5 19" /></svg></button>
    </li>)}</ul>
    {translationId && <QrNoticeTranslationEditor key={translationId} noticeId={translationId} onClose={() => setTranslationId(null)} />}
    {draft && <section aria-label="안내문 편집" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-extrabold">{draft.id ? "안내문 수정" : "안내문 추가"}</h2><button className="min-h-10 rounded-lg bg-slate-100 px-3 text-sm font-semibold" disabled={busy} onClick={discardDraft} type="button">닫기</button></div>
      <label className="block text-sm font-semibold">제목<input className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 px-3" maxLength={100} onChange={event => setDraft({ ...draft, title: event.target.value })} placeholder="예: 우리집 김치찌개가 특별한 점" value={draft.title} /></label>
      <div className="flex flex-wrap gap-2"><button className="min-h-10 rounded-lg bg-slate-100 px-3 text-sm font-semibold" disabled={busy} onClick={() => setBlocks(blocks => [...blocks, newTextBlock()])} type="button">+ 본문</button><button className="min-h-10 rounded-lg bg-slate-100 px-3 text-sm font-semibold" disabled={busy} onClick={() => setBlocks(blocks => [...blocks, newTextBlock("heading")])} type="button">+ 소제목</button><button className="min-h-10 rounded-lg bg-slate-100 px-3 text-sm font-semibold" disabled={busy} onClick={() => setBlocks(blocks => [...blocks, newTextBlock("bullet")])} type="button">+ 글머리표</button><label className="flex min-h-10 cursor-pointer items-center rounded-lg bg-blue-50 px-3 text-sm font-semibold text-blue-800">이미지 추가<input accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} multiple onChange={event => { void uploadImages(event.target.files); event.currentTarget.value = ""; }} type="file" /></label></div>
      {draft.blocks.length ? <ol className="space-y-3">{draft.blocks.map((block, index) => <li className="rounded-xl border border-slate-200 p-3" key={block.id}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-bold text-slate-500">{block.type === "image" ? "이미지" : block.style === "heading" ? "소제목" : block.style === "bullet" ? "글머리표" : "본문"}</span><div className="flex gap-1"><button aria-label="블록 위로" className="rounded bg-slate-100 px-2 py-1 text-xs" disabled={index === 0 || busy} onClick={() => setBlocks(items => { const next = [...items]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next; })} type="button">↑</button><button aria-label="블록 아래로" className="rounded bg-slate-100 px-2 py-1 text-xs" disabled={index === draft.blocks.length - 1 || busy} onClick={() => setBlocks(items => { const next = [...items]; [next[index], next[index + 1]] = [next[index + 1], next[index]]; return next; })} type="button">↓</button><button className="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700" disabled={busy} onClick={() => { setBlocks(items => items.filter((_, i) => i !== index)); if (block.type === "image") void fetch("/api/admin/qr-notices/images", { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetId: block.assetId }) }); }} type="button">삭제</button></div></div>
        {block.type === "image" ? <Image alt="안내 이미지 미리보기" className="max-h-80 max-w-full rounded-lg object-contain" height={900} src={`/api/qr/notices/images/${block.assetId}`} unoptimized width={1200} /> : <><div className="mb-2 flex flex-wrap gap-2"><select aria-label="본문 형식" className="rounded-lg border border-slate-300 px-2 py-1 text-sm" onChange={event => setBlocks(items => items.map((item, i) => i === index && item.type === "text" ? { ...item, style: event.target.value as "paragraph" | "heading" | "bullet" } : item))} value={block.style}><option value="paragraph">본문</option><option value="heading">소제목</option><option value="bullet">글머리표</option></select><button aria-pressed={block.bold} className="rounded-lg border border-slate-300 px-2 py-1 text-sm font-bold" onClick={() => setBlocks(items => items.map((item, i) => i === index && item.type === "text" ? { ...item, bold: !item.bold } : item))} type="button">굵게</button><button aria-pressed={block.highlight} className="rounded-lg border border-slate-300 bg-amber-50 px-2 py-1 text-sm" onClick={() => setBlocks(items => items.map((item, i) => i === index && item.type === "text" ? { ...item, highlight: !item.highlight } : item))} type="button">강조</button></div><textarea className="min-h-24 w-full resize-y rounded-lg border border-slate-300 p-3 text-sm leading-6" maxLength={5000} onChange={event => setBlocks(items => items.map((item, i) => i === index && item.type === "text" ? { ...item, text: event.target.value } : item))} placeholder="안내 내용을 입력하세요. 줄바꿈과 문단 나누기가 유지됩니다." value={block.text} /></>}
        {block.type === "text" && <div className="mt-2 flex flex-wrap gap-2">
          <label className="text-sm">글자 크기 <select className="rounded-lg border border-slate-300 p-1" value={block.fontSize ?? "default"} onChange={event => setBlocks(items => items.map((item, i) => i === index && item.type === "text" ? { ...item, fontSize: event.target.value === "default" ? undefined : event.target.value as "small" | "medium" | "large" } : item))}><option value="default">기본</option><option value="small">작게</option><option value="medium">보통</option><option value="large">크게</option></select></label>
          <label className="text-sm">정렬 <select className="rounded-lg border border-slate-300 p-1" value={block.align ?? "left"} onChange={event => setBlocks(items => items.map((item, i) => i === index && item.type === "text" ? { ...item, align: event.target.value as "left" | "center" | "right" } : item))}><option value="left">왼쪽</option><option value="center">가운데</option><option value="right">오른쪽</option></select></label>
        </div>}
      </li>)}</ol> : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">본문이나 이미지를 추가해 주세요.</p>}
      <div className="flex flex-wrap justify-end gap-2"><button className="min-h-11 rounded-xl bg-slate-100 px-4 font-semibold" disabled={busy} onClick={discardDraft} type="button">취소</button><button className="min-h-11 rounded-xl bg-blue-700 px-5 font-bold text-white disabled:opacity-50" disabled={busy} onClick={() => void save()} type="button">{busy ? "처리 중…" : "저장"}</button></div>
    </section>}
  </div>;
}
