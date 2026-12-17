"use client";

import { useEffect, useState } from "react";
import { QR_NOTICE_MANUAL_LANGUAGES, type QrNoticeManualLanguage, type QrNoticeManualTranslations, type QrNoticeTranslation } from "@/lib/qr-notice-model";

const names: Record<QrNoticeManualLanguage, string> = { en: "영어", ja: "일본어", "zh-CN": "중국어 간체", "zh-TW": "중국어 번체" };

export default function QrNoticeTranslationEditor({ noticeId, onClose }: { noticeId: string; onClose: () => void }) {
  const [original, setOriginal] = useState<QrNoticeTranslation | null>(null);
  const [values, setValues] = useState<QrNoticeManualTranslations>({});
  const [revision, setRevision] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/qr-notices/${noticeId}`, { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error("안내문을 불러오지 못했습니다.");
        const saved: QrNoticeManualTranslations = data.korean.manualTranslations ?? {};
        for (const language of ["en", "ja"] as const) {
          const legacy = data.legacy?.[language] as QrNoticeTranslation | undefined;
          if (!legacy) continue;
          const entries = { ...saved[language] };
          if (!entries.title && legacy.title) entries.title = { text: legacy.title, source: "" };
          for (const block of legacy.blocks) {
            if (block.type === "text" && !entries[block.id] && data.korean.blocks.some((original: { id: string }) => original.id === block.id)) entries[block.id] = { text: block.text, source: "" };
          }
          saved[language] = entries;
        }
        setOriginal(data.korean); setValues(saved); setRevision(data.revision);
      }).catch(() => { if (!controller.signal.aborted) setMessage("안내문을 불러오지 못했습니다."); });
    return () => controller.abort();
  }, [noticeId]);
  const save = async () => {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/admin/qr-notices/${noticeId}`, { method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision, manualTranslations: values }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "번역을 저장하지 못했습니다.");
      onClose();
    } catch (error) { setMessage(error instanceof Error ? error.message : "번역을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  };
  const fields = original ? [{ id: "title", text: original.title }, ...original.blocks.flatMap(block => block.type === "text" ? [{ id: block.id, text: block.text }] : [])] : [];
  return <section aria-label="외국어 등록" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
    <div className="flex justify-between gap-3"><h2 className="text-lg font-bold">외국어 등록</h2><button disabled={busy} onClick={onClose} type="button">닫기</button></div>
    {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
    {fields.map(field => <div className="space-y-2 border-b border-slate-200 pb-4" key={field.id}>
      <p className="whitespace-pre-wrap font-semibold">한국어 원문: {field.text}</p>
      {QR_NOTICE_MANUAL_LANGUAGES.map(language => {
        const entry = values[language]?.[field.id];
        const change = (text: string) => setValues(current => ({ ...current, [language]: { ...current[language], [field.id]: { text, source: field.text } } }));
        const props = { className: "mt-1 w-full rounded-lg border border-slate-300 p-2", value: entry?.text ?? "", maxLength: field.id === "title" ? 100 : 5000, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(event.target.value) };
        return <label className="block text-sm" key={language}>{names[language]} {entry?.text && entry.source !== field.text && <span className="text-amber-700">원문 변경됨</span>}{field.id === "title" ? <input {...props} /> : <textarea {...props} rows={3} />}</label>;
      })}
    </div>)}
    {original && <button className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50" disabled={busy} onClick={() => void save()} type="button">전체 번역 저장</button>}
  </section>;
}
