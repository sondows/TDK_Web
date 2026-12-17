"use client";
/* eslint-disable @next/next/no-img-element -- local object URLs are previews of files not yet uploaded. */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { readJsonResponse } from "@/lib/api-response";
import { CAPTION_LANGUAGES, CAPTION_LANGUAGE_LABELS, parseForeignCaptions, parseKoreanCaptions } from "@/lib/webtoon-caption-import";
import WebtoonThumbnailCrop from "./WebtoonThumbnailCrop";
import WebtoonCaptionEditor from "./WebtoonCaptionEditor";
import WebtoonFittedCaption from "@/app/webtoon/WebtoonFittedCaption";
import type { WebtoonCaptionBox } from "@/lib/webtoon-model";
import { detectSpeechBubbleInFile } from "@/lib/webtoon-bubble-detection";
import WebtoonImageReplaceButton from "./WebtoonImageReplaceButton";

type Language = typeof CAPTION_LANGUAGES[number];
type Scene = { id: string; file: File; url: string; caption: string; captionBox?: WebtoonCaptionBox; translations: Partial<Record<Language, string>> };
type Draft = { id: string; slug: string; revision: number };
export default function WebtoonNewEditor() {
  const router = useRouter();
  const [title, setTitle] = useState(""); const [thumbnail, setThumbnail] = useState<File | null>(null); const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [sceneGapPx, setSceneGapPx] = useState(0);
  const [cropFile, setCropFile] = useState<File | null>(null); const [scenes, setScenes] = useState<Scene[]>([]);
  const [titleTranslations, setTitleTranslations] = useState<Partial<Record<Language, string>>>({});
  const [tab, setTab] = useState<"ko" | "foreign">("ko"); const [language, setLanguage] = useState<Language>("en");
  const [importText, setImportText] = useState<string | null>(null); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [preview, setPreview] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null); const [imagePreview, setImagePreview] = useState<string | null>(null); const [replaceId, setReplaceId] = useState<string | null>(null); const replaceRef = useRef<HTMLInputElement>(null); const drag = useRef<{ from: number; to: number } | null>(null); const [target, setTarget] = useState<number | null>(null);
  const urls = useRef<string[]>([]); const thumbRef = useRef<HTMLInputElement>(null); const sceneRef = useRef<HTMLInputElement>(null);
  const objectUrl = (file: File) => { const url = URL.createObjectURL(file); urls.current.push(url); return url; };
  useEffect(() => { const current = urls.current; return () => { for (const url of current) URL.revokeObjectURL(url); }; }, []);
  const leave = async () => {
    if ((title || thumbnail || scenes.length) && !window.confirm("저장하지 않은 변경사항이 있습니다. 목록으로 이동할까요?")) return;
    if (draft) {
      try { const path = `/api/admin/webtoons/${draft.id}`; const response = await fetch(path, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: draft.revision }) }); if (!response.ok) throw new Error("임시 웹툰을 정리하지 못했습니다. 다시 시도해 주세요."); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "임시 웹툰을 정리하지 못했습니다."); return; }
    }
    router.push("/tdkadm/webtoons");
  };
  const applyImport = () => {
    if (importText === null) return;
    if (tab === "ko") {
      const parsed = parseKoreanCaptions(importText, scenes.length); if (!parsed.ok) { setError(parsed.message); return; }
      if (scenes.some(scene => scene.caption.trim()) && !window.confirm("기존 한국어 자막을 덮어쓸까요?")) return;
      setScenes(current => current.map((scene, index) => ({ ...scene, caption: parsed.groups[index] })));
    } else {
      const parsed = parseForeignCaptions(importText, scenes.length); if (!parsed.ok) { setError(parsed.message); return; }
      if (scenes.some(scene => Object.values(scene.translations).some(Boolean)) && !window.confirm("기존 외국어 자막을 덮어쓸까요?")) return;
      setScenes(current => current.map((scene, index) => ({ ...scene, translations: parsed.groups[index] })));
    }
    setImportText(null); setError("");
  };
  const save = async () => {
    if (busy) return; if (!title.trim()) { setError("제목을 입력해 주세요."); return; } setBusy(true); setError("");
    let active = draft;
    let canRemoveDraft = true;
    try {
      if (!active) {
        const path = "/api/admin/webtoons"; const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ titleKo: title.trim() }) });
        const data = await readJsonResponse<{ message?: string; webtoon: Draft }>(response, path, "webtoon-create", "POST");
        if (!response.ok) throw new Error(data.message || "웹툰을 등록하지 못했습니다."); active = data.webtoon; setDraft(active);
      }
      const upload = async (file: File) => {
        const path = `/api/admin/webtoons/${active!.id}/images`; const body = new FormData(); body.set("file", file);
        const response = await fetch(path, { method: "POST", body }); const data = await readJsonResponse<{ message?: string; asset: { assetId: string } }>(response, path, "webtoon-image", "POST");
        if (!response.ok) throw new Error(data.message || "이미지 업로드에 실패했습니다."); return data.asset.assetId;
      };
      const thumbnailAssetId = thumbnail ? await upload(thumbnail) : null;
      const panels = [];
      for (const scene of scenes) panels.push({ id: scene.id, assetId: await upload(scene.file), captionKo: scene.caption, captionBox: scene.captionBox, overlays: [] });
      const captions = Object.fromEntries(scenes.map(scene => [scene.id, Object.fromEntries(Object.entries(scene.translations).map(([code, text]) => [code, { text, sourceHash: null }]))]));
      const translations = { title: Object.fromEntries(Object.entries(titleTranslations).map(([code, text]) => [code, { text, sourceHash: null }])), captions, overlays: {} };
      const path = `/api/admin/webtoons/${active.id}`; canRemoveDraft = false; const response = await fetch(path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: active.revision, slug: active.slug, titleKo: title.trim(), thumbnailAssetId, panels, translations, sceneGapPx }) });
      const data = await readJsonResponse<{ message?: string }>(response, path, "webtoon-save", "PUT");
      if (!response.ok) { canRemoveDraft = true; throw new Error(data.message || "웹툰을 저장하지 못했습니다."); }
      setDraft(null); router.push("/tdkadm/webtoons");
    } catch (cause) {
      let message = cause instanceof Error ? cause.message : "웹툰을 저장하지 못했습니다.";
      if (active && canRemoveDraft) {
        try {
          const path = `/api/admin/webtoons/${active.id}`;
          const response = await fetch(path, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: active.revision }) });
          if (!response.ok) throw new Error("임시 데이터 정리 실패");
          setDraft(null);
        } catch { message += " 임시 데이터 정리에 실패했습니다. 목록으로 이동하기 전에 다시 시도해 주세요."; }
      } else if (active) message += " 저장 결과를 확인할 수 없습니다. 목록에서 등록 여부를 확인해 주세요.";
      setError(message);
    }
    finally { setBusy(false); }
  };
  return <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
    <header className="flex flex-wrap items-center gap-2"><button aria-label="대표 이미지 선택" className="grid h-[50px] w-[80px] place-items-center border bg-slate-50" onClick={() => thumbRef.current?.click()} type="button">{thumbnailUrl ? <img alt="대표 이미지" className="h-full w-full object-cover" src={thumbnailUrl} /> : "＋"}</button><label htmlFor="new-webtoon-title">제목</label><input id="new-webtoon-title" className="min-w-36 flex-1 rounded border p-2" value={title} onChange={event => setTitle(event.target.value)} /><button className="rounded border px-3 py-2" disabled={busy} onClick={() => void leave()} type="button">목록</button><button className="rounded border px-3 py-2" onClick={() => setPreview(true)} type="button">미리보기</button><button className="rounded bg-blue-700 px-3 py-2 text-white" disabled={busy} onClick={() => void save()} type="button">저장</button></header>
    {error && <p className="rounded bg-red-50 p-3 text-red-700" role="alert">{error}</p>}
    <div className="flex flex-wrap items-center gap-2"><button aria-pressed={tab === "ko"} className={`rounded border px-3 py-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${tab === "ko" ? "border-blue-700 bg-blue-700 font-semibold text-white" : "bg-white hover:bg-slate-50"}`} onClick={() => setTab("ko")} type="button">기본 설정</button><button aria-pressed={tab === "foreign"} className={`rounded border px-3 py-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${tab === "foreign" ? "border-blue-700 bg-blue-700 font-semibold text-white" : "bg-white hover:bg-slate-50"}`} onClick={() => setTab("foreign")} type="button">외국어 번역</button><button className="ml-auto rounded border px-3 py-2" onClick={() => { setError(""); setImportText(""); }} type="button">자막 불러오기</button>{tab === "ko" && <button className="rounded border px-3 py-2" onClick={() => sceneRef.current?.click()} type="button">이미지 추가</button>}</div>
    {tab === "foreign" && <div className="flex gap-2"><select aria-label="번역 언어" className="w-36 max-w-full shrink-0 rounded border p-2" value={language} onChange={event => setLanguage(event.target.value as Language)}>{CAPTION_LANGUAGES.map(code => <option key={code} value={code}>{CAPTION_LANGUAGE_LABELS[code]}</option>)}</select><input aria-label="제목 번역" className="min-w-0 flex-1 rounded border p-2" placeholder="제목 번역" value={titleTranslations[language] ?? ""} onChange={event => setTitleTranslations({ ...titleTranslations, [language]: event.target.value })} /></div>}
    <label className="flex items-center gap-2 rounded border bg-white p-3 text-sm font-semibold">장면 사이 여백<input aria-label="장면 사이 여백" className="w-24 rounded border p-2 text-right" type="number" min={0} max={100} step={5} value={sceneGapPx} onChange={event => setSceneGapPx(Math.max(0, Math.min(100, Math.round((Number(event.target.value) || 0) / 5) * 5)))} />px</label>
    <ol>{scenes.map((scene, index) => <li className={`flex min-h-[76px] items-center gap-2 border-b py-1 ${target === index ? "border-t-2 border-t-blue-600" : ""}`} data-scene-index={index} key={scene.id}><button aria-label="장면 순서 이동" className="touch-none cursor-grab text-xl text-slate-400" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { from: index, to: index }; }} onPointerMove={event => { if (!drag.current) return; const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-scene-index]"); if (row) { drag.current.to = Number(row.dataset.sceneIndex); setTarget(drag.current.to); } }} onPointerUp={() => { const current = drag.current; if (current && current.from !== current.to) setScenes(old => { const next = [...old]; const [item] = next.splice(current.from, 1); next.splice(current.to, 0, item); return next; }); drag.current = null; setTarget(null); }} onPointerCancel={() => { drag.current = null; setTarget(null); }} type="button">⠿</button><button aria-label={scene.captionBox ? "말풍선 위치 설정" : "말풍선 위치 미설정"} onClick={() => setImagePreview(scene.id)} type="button"><img alt="장면" className="max-h-[60px] w-[60px] object-contain" src={scene.url} />{!scene.captionBox && <span className="block text-xs text-amber-700">위치 미설정</span>}</button>{tab === "foreign" && <span className="w-1/4 whitespace-pre-wrap text-sm">{scene.caption}</span>}<textarea aria-label={tab === "ko" ? "한국어 자막" : `${language} 자막`} className="min-w-0 flex-1 rounded border p-2" rows={2} value={tab === "ko" ? scene.caption : scene.translations[language] ?? ""} onChange={event => { const text = event.target.value; setScenes(current => current.map(item => item.id !== scene.id ? item : tab === "ko" ? { ...item, caption: text } : { ...item, translations: { ...item.translations, [language]: text } })); }} />{tab === "ko" && <><WebtoonImageReplaceButton onClick={() => { setReplaceId(scene.id); replaceRef.current?.click(); }} /><button aria-label="장면 삭제" className="inline-flex size-10 shrink-0 items-center justify-center text-xl text-red-700" onClick={() => setScenes(current => current.filter(item => item.id !== scene.id))} title="장면 삭제" type="button">✕</button></>}</li>)}</ol>
    <input ref={thumbRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={event => { const file = event.target.files?.[0]; if (file) setCropFile(file); event.currentTarget.value = ""; }} /><input ref={sceneRef} type="file" accept="image/jpeg,image/png,image/webp" hidden multiple onChange={event => { const files = Array.from(event.target.files ?? []); event.currentTarget.value = ""; void Promise.all(files.map(async file => { const detected = await detectSpeechBubbleInFile(file); return { id: crypto.randomUUID(), file, url: objectUrl(file), caption: "", translations: {}, ...(detected ? { captionBox: { ...detected, fontSize: 4, bold: false, color: "#000000" } } : {}) }; })).then(rows => setScenes(current => [...current, ...rows])); }} />
    <input ref={replaceRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={event => { const file = event.target.files?.[0]; const previous = scenes.find(item => item.id === replaceId); if (file && previous) { const keepBox = Boolean(previous.captionBox && window.confirm("기존 말풍선 위치를 유지할까요? 확인은 유지, 취소는 새 이미지에서 다시 감지합니다.")); void detectSpeechBubbleInFile(file).then(detected => setScenes(current => current.map(scene => scene.id === replaceId ? { ...scene, file, url: objectUrl(file), captionBox: keepBox ? scene.captionBox : detected ? { ...detected, fontSize: 4, bold: false, color: "#000000" } : undefined } : scene))); } event.currentTarget.value = ""; }} />{imagePreview && scenes.map((scene, index) => scene.id === imagePreview ? <WebtoonCaptionEditor key={scene.id} src={scene.url} text={scene.caption} initial={scene.captionBox} previous={index > 0 ? scenes[index - 1].captionBox : undefined} onCancel={() => setImagePreview(null)} onApply={captionBox => { setScenes(current => current.map(item => item.id === scene.id ? { ...item, captionBox } : item)); setImagePreview(null); }} /> : null)}
    {cropFile && <WebtoonThumbnailCrop file={cropFile} onCancel={() => setCropFile(null)} onApply={async file => { setThumbnail(file); setThumbnailUrl(objectUrl(file)); setCropFile(null); }} />}
    {importText !== null && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"><section aria-modal="true" role="dialog" className="w-full max-w-xl rounded bg-white p-4"><h2 className="font-bold">자막 불러오기</h2><p className="my-2 text-sm">빈 줄로 장면을 구분하세요.{tab === "foreign" && " 영어, 일본어, 중국어 간체, 번체 순서로 4줄을 입력하세요."}</p><textarea aria-label="불러올 자막" className="w-full rounded border p-2" rows={12} value={importText} onChange={event => setImportText(event.target.value)} />{error && <p role="alert" className="text-red-700">{error}</p>}<div className="flex justify-end gap-2"><button className="rounded border px-3 py-2" onClick={() => setImportText(null)} type="button">취소</button><button className="rounded bg-blue-700 px-3 py-2 text-white" onClick={applyImport} type="button">적용</button></div></section></div>}
    {preview && <div className="fixed inset-0 z-[100] overflow-auto bg-white"><button className="sticky left-full top-2 z-10 m-2 rounded bg-slate-100 p-2" onClick={() => setPreview(false)} type="button">닫기</button>{scenes.map((scene, index) => <section className="relative bg-white" key={scene.id} style={{ paddingBottom: index < scenes.length - 1 ? sceneGapPx : 0 }}><img alt="" className="block h-auto w-full" src={scene.url} />{scene.caption && scene.captionBox && <WebtoonFittedCaption box={scene.captionBox} text={scene.caption} />}</section>)}</div>}
  </main>;
}
