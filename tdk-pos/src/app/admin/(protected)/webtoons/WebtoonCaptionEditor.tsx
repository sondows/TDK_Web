"use client";
/* eslint-disable @next/next/no-img-element -- editor accepts authenticated images and temporary object URLs. */
import { useCallback, useRef, useState } from "react";
import type { WebtoonCaptionBox } from "@/lib/webtoon-model";
import WebtoonFittedCaption, { type CaptionLayoutStatus } from "@/app/webtoon/WebtoonFittedCaption";
import { captionPolygonForBox, moveCaptionPolygon, translateCaptionPolygon, withCaptionPolygon, type CaptionPolygon } from "@/lib/webtoon-caption-polygon";
import { CAPTION_FONT_SIZE_MAX, CAPTION_FONT_SIZE_MIN, normalizeCaptionFontSize, parseCaptionFontSizeInput, stepCaptionFontSize } from "@/lib/webtoon-caption-font-size";
import { detectSpeechBubble } from "@/lib/webtoon-bubble-detection";

const DEFAULT_BOX: WebtoonCaptionBox = { x: 10, y: 10, width: 80, height: 20, fontSize: 4, bold: false, color: "#000000" };
type Drag = { mode: "point" | "move"; index: number; startX: number; startY: number; points: CaptionPolygon };
const HANDLE_NAMES = ["왼쪽 상단", "상단 중앙", "오른쪽 상단", "오른쪽 중앙", "오른쪽 하단", "하단 중앙", "왼쪽 하단", "왼쪽 중앙"];

export default function WebtoonCaptionEditor({ src, text, initial, previous, onCancel, onApply }: { src: string; text: string; initial?: WebtoonCaptionBox; previous?: WebtoonCaptionBox; onCancel: () => void; onApply: (box: WebtoonCaptionBox) => void }) {
  const [box, setBox] = useState<WebtoonCaptionBox>(() => {
    const value = initial ?? DEFAULT_BOX;
    return { ...value, fontSize: normalizeCaptionFontSize(value.fontSize) };
  });
  const [detectionFailed, setDetectionFailed] = useState(false);
  const [layoutStatus, setLayoutStatus] = useState<CaptionLayoutStatus | null>(null);
  const reportLayoutStatus = useCallback((value: CaptionLayoutStatus) => setLayoutStatus(value), []);
  const adjustFontSize = (direction: -1 | 1) => setBox(value => ({ ...value, fontSize: stepCaptionFontSize(value.fontSize, direction) }));
  const image = useRef<HTMLDivElement>(null);
  const pointer = useRef<Drag | null>(null);
  const points = captionPolygonForBox(box);
  const localPoints = points.map(point => `${((point.x - box.x) / box.width) * 100},${((point.y - box.y) / box.height) * 100}`).join(" ");
  const start = (event: React.PointerEvent<HTMLElement>, mode: Drag["mode"], index = -1) => {
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { mode, index, startX: event.clientX, startY: event.clientY, points };
  };
  const move = (event: React.PointerEvent<HTMLElement>) => {
    const current = pointer.current, bounds = image.current?.getBoundingClientRect();
    if (!current || !bounds || !bounds.width || !bounds.height) return;
    const dx = (event.clientX - current.startX) / bounds.width * 100, dy = (event.clientY - current.startY) / bounds.height * 100;
    const next = current.mode === "move" ? translateCaptionPolygon(current.points, dx, dy) : moveCaptionPolygon(current.points, current.index, dx, dy);
    setBox(value => withCaptionPolygon(value, next));
  };
  const autoDetect = () => {
    const element = image.current?.querySelector("img");
    setDetectionFailed(false);
    if (!element || !element.complete || !element.naturalWidth) { setDetectionFailed(true); return; }
    const scale = Math.min(1, 640 / Math.max(element.naturalWidth, element.naturalHeight));
    const canvas = document.createElement("canvas"); canvas.width = Math.max(16, Math.round(element.naturalWidth * scale)); canvas.height = Math.max(16, Math.round(element.naturalHeight * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true }); if (!context) return;
    try {
      context.drawImage(element, 0, 0, canvas.width, canvas.height);
      const detected = detectSpeechBubble(context.getImageData(0, 0, canvas.width, canvas.height));
      if (!detected) { setDetectionFailed(true); return; }
      setBox(value => ({ ...value, ...detected, points: detected.points, fontSize: value.fontSize, bold: value.bold, color: value.color }));
    } catch { setDetectionFailed(true); }
  };
  return <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4"><section aria-modal="true" aria-labelledby="webtoon-caption-editor" className="flex max-h-[95dvh] w-full max-w-3xl flex-col rounded-xl bg-white p-4" role="dialog">
    <h2 className="font-bold" id="webtoon-caption-editor">말풍선 자막 위치</h2><div className="mt-3 min-h-0 overflow-auto"><div className="relative mx-auto w-full" ref={image}><img alt="장면 이미지" className="block h-auto w-full" src={src} /><WebtoonFittedCaption box={box} text={text} onLayoutStatus={reportLayoutStatus} />
      <svg aria-hidden="true" className="pointer-events-none absolute border-0" style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.width}%`, height: `${box.height}%` }} viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points={localPoints} fill="rgba(37,99,235,0.05)" stroke="#2563eb" strokeWidth="1.2" vectorEffect="non-scaling-stroke" /></svg>
      <button aria-label="말풍선 자막 영역 이동" className="absolute touch-none cursor-move bg-transparent" style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.width}%`, height: `${box.height}%`, clipPath: `polygon(${localPoints.split(" ").map(point => point.replace(",", "% ") + "%").join(",")})` }} onPointerDown={event => start(event, "move")} onPointerMove={move} onPointerUp={() => { pointer.current = null; }} onPointerCancel={() => { pointer.current = null; }} type="button" />
      {points.map((point, index) => <button key={index} aria-label={`자막 영역 조절점 ${HANDLE_NAMES[index]}`} className="absolute size-7 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-white bg-blue-700 shadow" style={{ left: `${point.x}%`, top: `${point.y}%` }} onPointerDown={event => start(event, "point", index)} onPointerMove={move} onPointerUp={() => { pointer.current = null; }} onPointerCancel={() => { pointer.current = null; }} type="button" />)}
    </div></div>
    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm"><button className="rounded border px-3 py-2" onClick={autoDetect} type="button">자동 감지</button><button className="rounded border px-3 py-2" disabled={!previous} onClick={() => previous && setBox({ ...previous, points: captionPolygonForBox(previous) })} type="button">이전 장면 위치 가져오기</button><div className="flex items-center gap-2"><span>글자 크기</span><div className="flex items-center gap-1"><button aria-label="글자 크기 감소" className="h-9 w-9 rounded border" disabled={box.fontSize <= CAPTION_FONT_SIZE_MIN} onClick={() => adjustFontSize(-1)} type="button">−</button><input aria-label="글자 크기" className="h-9 w-16 rounded border text-center" type="number" min={CAPTION_FONT_SIZE_MIN} max={CAPTION_FONT_SIZE_MAX} step={1} value={box.fontSize} onChange={event => { const fontSize = parseCaptionFontSizeInput(event.target.value); if (fontSize !== null) setBox(value => ({ ...value, fontSize })); }} /><button aria-label="글자 크기 증가" className="h-9 w-9 rounded border" disabled={box.fontSize >= CAPTION_FONT_SIZE_MAX} onClick={() => adjustFontSize(1)} type="button">+</button></div></div><label><input type="checkbox" checked={box.bold} onChange={event => setBox({ ...box, bold: event.target.checked })} /> 굵게</label><label>글자색 <input type="color" value={box.color} onChange={event => setBox({ ...box, color: event.target.value })} /></label></div>
    {detectionFailed && <p className="mt-2 text-sm text-amber-700" role="status">말풍선을 자동으로 찾지 못했습니다. 위치를 직접 설정해 주세요.</p>}
    {layoutStatus === "insufficient" && <p className="mt-2 text-sm text-amber-700" role="status">자막 영역이 좁습니다. 영역을 넓히거나 글자 크기를 줄여 주세요.</p>}
    {layoutStatus === "error" && <p className="mt-2 text-sm text-red-700" role="alert">자막을 표시하지 못했습니다. 자막 영역을 다시 설정해 주세요.</p>}
    <div className="mt-3 flex justify-end gap-2"><button className="rounded border px-3 py-2" onClick={onCancel} type="button">취소</button><button className="rounded bg-blue-700 px-3 py-2 text-white" onClick={() => onApply({ ...box, points })} type="button">적용</button></div>
  </section></div>;
}
