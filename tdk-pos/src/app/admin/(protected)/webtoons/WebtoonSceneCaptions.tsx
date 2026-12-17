"use client";
import { useRef, useState } from "react";
import type { WebtoonPanel, WebtoonTranslations } from "@/lib/webtoon-model";
import { CAPTION_LANGUAGES, CAPTION_LANGUAGE_LABELS, parseForeignCaptions, parseKoreanCaptions } from "@/lib/webtoon-caption-import";
import WebtoonAdminImage from "./WebtoonAdminImage";
import WebtoonCaptionEditor from "./WebtoonCaptionEditor";
import WebtoonImageReplaceButton from "./WebtoonImageReplaceButton";

type Content = { titleKo: string; panels: WebtoonPanel[]; translations: WebtoonTranslations };
export default function WebtoonSceneCaptions<T extends Content>({ value, onChange, onAdd, onReplace, onRemove, onMove }: { value: T; onChange: (value: T) => void; onAdd: () => void; onReplace: (id: string) => void; onRemove: (id: string) => void; onMove: (from: number, to: number) => void }) {
  const [tab, setTab] = useState<"ko" | "foreign">("ko");
  const [language, setLanguage] = useState<(typeof CAPTION_LANGUAGES)[number]>("en");
  const [input, setInput] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [editingPanel, setEditingPanel] = useState<string | null>(null); const [target, setTarget] = useState<number | null>(null);
  const drag = useRef<{ from: number; to: number } | null>(null);
  const apply = () => {
    if (input === null) return;
    if (tab === "ko") {
      const result = parseKoreanCaptions(input, value.panels.length);
      if (!result.ok) { setError(result.message); return; }
      if ((value.titleKo.trim() || value.panels.some(panel => panel.captionKo?.trim())) && !window.confirm("기존 타이틀 또는 한국어 자막을 덮어쓸까요?")) return;
      onChange({ ...value, titleKo: result.groups[0], panels: value.panels.map((panel, index) => ({ ...panel, captionKo: result.groups[index + 1] })) });
    } else {
      const result = parseForeignCaptions(input, value.panels.length);
      if (!result.ok) { setError(result.message); return; }
      const hasExistingTranslations = CAPTION_LANGUAGES.some(code => value.translations.title?.[code]?.text?.trim())
        || value.panels.some(panel => CAPTION_LANGUAGES.some(code => value.translations.captions?.[panel.id]?.[code]?.text?.trim()));
      if (hasExistingTranslations && !window.confirm("기존 외국어 타이틀 또는 자막을 덮어쓸까요?")) return;
      const captions = { ...value.translations.captions };
      value.panels.forEach((panel, index) => { captions[panel.id] = Object.fromEntries(CAPTION_LANGUAGES.map(code => [code, { text: result.groups[index + 1][code], sourceHash: null }])); });
      const title = { ...value.translations.title, ...Object.fromEntries(CAPTION_LANGUAGES.map(code => [code, { text: result.groups[0][code], sourceHash: null }])) };
      onChange({ ...value, translations: { ...value.translations, title, captions } });
    }
    setInput(null); setError("");
  };
  return <section className="space-y-3 rounded-lg border bg-white p-4">
    <div className="flex flex-wrap items-center gap-2"><button aria-pressed={tab === "ko"} className={`rounded border px-3 py-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${tab === "ko" ? "border-blue-700 bg-blue-700 font-semibold text-white" : "bg-white hover:bg-slate-50"}`} onClick={() => setTab("ko")} type="button">기본 설정</button><button aria-pressed={tab === "foreign"} className={`rounded border px-3 py-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${tab === "foreign" ? "border-blue-700 bg-blue-700 font-semibold text-white" : "bg-white hover:bg-slate-50"}`} onClick={() => setTab("foreign")} type="button">외국어 번역</button><button className="ml-auto rounded border px-3 py-2" onClick={() => { setError(""); setInput(""); }} type="button">자막 불러오기</button>{tab === "ko" && <button className="rounded border px-3 py-2" onClick={onAdd} type="button">이미지 추가</button>}</div>
    {tab === "foreign" && <div className="flex gap-2"><select aria-label="자막 언어" className="w-36 max-w-full shrink-0 rounded border p-2" value={language} onChange={event => setLanguage(event.target.value as typeof language)}>{CAPTION_LANGUAGES.map(code => <option key={code} value={code}>{CAPTION_LANGUAGE_LABELS[code]}</option>)}</select><input aria-label="제목 번역" className="min-w-0 flex-1 rounded border p-2" placeholder={`제목 번역 · ${value.titleKo}`} value={value.translations.title?.[language]?.text ?? ""} onChange={event => onChange({ ...value, translations: { ...value.translations, title: { ...value.translations.title, [language]: { text: event.target.value, sourceHash: value.translations.title?.[language]?.sourceHash ?? null } } } })} /></div>}
    {value.panels.map((panel, index) => <div data-scene-index={index} className={`flex min-h-[72px] items-center gap-3 border-b py-1 ${target === index ? "border-t-2 border-t-blue-600" : ""}`} key={panel.id}>
      {tab === "ko" && <button aria-label="장면 순서 이동" className="touch-none cursor-grab text-xl text-slate-400" type="button" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { from: index, to: index }; }} onPointerMove={event => { if (!drag.current) return; const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-scene-index]"); if (row) { drag.current.to = Number(row.dataset.sceneIndex); setTarget(drag.current.to); } }} onPointerUp={() => { const item = drag.current; if (item && item.from !== item.to) onMove(item.from, item.to); drag.current = null; setTarget(null); }} onPointerCancel={() => { drag.current = null; setTarget(null); }}>⠿</button>}
      <button aria-label={panel.captionBox ? "말풍선 위치 설정" : "말풍선 위치 미설정"} onClick={() => setEditingPanel(panel.id)} type="button"><WebtoonAdminImage alt="장면 이미지" className="max-h-[60px] w-[60px] object-contain" src={`/api/webtoons/images/${panel.assetId}`} />{!panel.captionBox && <span className="block text-xs text-amber-700">위치 미설정</span>}</button>
      {tab === "foreign" && <span className="w-1/4 whitespace-pre-wrap text-sm text-slate-600">{panel.captionKo}</span>}
      <textarea aria-label={tab === "ko" ? "한국어 자막" : `${language} 자막`} className="min-w-0 flex-1 rounded border p-2" rows={2} value={tab === "ko" ? panel.captionKo ?? "" : value.translations.captions?.[panel.id]?.[language]?.text ?? ""} onChange={event => {
        const text = event.target.value;
        if (tab === "ko") onChange({ ...value, panels: value.panels.map(item => item.id === panel.id ? { ...item, captionKo: text } : item) });
        else onChange({ ...value, translations: { ...value.translations, captions: { ...value.translations.captions, [panel.id]: { ...value.translations.captions?.[panel.id], [language]: { text, sourceHash: value.translations.captions?.[panel.id]?.[language]?.sourceHash ?? null } } } } });
      }} />{tab === "ko" && <><WebtoonImageReplaceButton onClick={() => onReplace(panel.id)} /><button aria-label="장면 삭제" className="inline-flex size-10 shrink-0 items-center justify-center text-xl text-red-700" onClick={() => onRemove(panel.id)} title="장면 삭제" type="button">✕</button></>}
    </div>)}
    {input !== null && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"><section aria-modal="true" className="w-full max-w-xl rounded-xl bg-white p-4" role="dialog"><h2 className="font-bold">자막 불러오기</h2><p className="mt-2 text-sm text-slate-600">첫 문단은 타이틀, 이후 문단은 장면별 자막입니다. 빈 줄로 구분하세요.</p>{tab === "foreign" && <p className="mt-1 text-sm text-slate-600">외국어는 문단마다 영어, 일본어, 중국어 간체, 중국어 번체 순서로 4줄을 입력하세요.</p>}<textarea aria-label="불러올 자막" className="mt-3 w-full rounded border p-2" rows={12} value={input} onChange={event => setInput(event.target.value)} />{error && <p className="text-sm text-red-700" role="alert">{error}</p>}<div className="mt-3 flex justify-end gap-2"><button className="rounded border px-3 py-2" onClick={() => setInput(null)} type="button">취소</button><button className="rounded bg-blue-700 px-3 py-2 text-white" onClick={apply} type="button">적용</button></div></section></div>}
    {editingPanel && value.panels.map((panel, index) => panel.id === editingPanel ? <WebtoonCaptionEditor key={panel.id} src={`/api/webtoons/images/${panel.assetId}`} text={panel.captionKo ?? ""} initial={panel.captionBox} previous={index > 0 ? value.panels[index - 1].captionBox : undefined} onCancel={() => setEditingPanel(null)} onApply={captionBox => { onChange({ ...value, panels: value.panels.map(item => item.id === panel.id ? { ...item, captionBox } : item) }); setEditingPanel(null); }} /> : null)}
  </section>;
}
