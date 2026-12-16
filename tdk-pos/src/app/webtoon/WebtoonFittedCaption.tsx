"use client";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { WebtoonCaptionBox, WebtoonLocale } from "@/lib/webtoon-model";
import { captionPolygonForBox } from "@/lib/webtoon-caption-polygon";
import { fitCaptionText, type CaptionTextLayout } from "@/lib/webtoon-caption-layout";

const CAPTION_FONT = 'Arial, "Noto Sans KR", sans-serif';
export type CaptionLayoutStatus = "empty" | "fits" | "insufficient" | "error";

export default function WebtoonFittedCaption({ box, text, locale = "ko", onLayoutStatus }: { box: WebtoonCaptionBox; text: string; locale?: WebtoonLocale; onLayoutStatus?: (status: CaptionLayoutStatus) => void }) {
  const area = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<CaptionTextLayout>({ fontSize: 1, lines: [], fits: true });
  const pointKey = useMemo(() => captionPolygonForBox(box).map(point => `${point.x},${point.y}`).join(";"), [box]);
  useLayoutEffect(() => {
    const element = area.current, image = element?.parentElement;
    if (!element || !image) return;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const width = image.clientWidth * box.width / 100, height = image.clientHeight * box.height / 100;
        if (!width || !height) return;
        try {
          const points = captionPolygonForBox(box).map(point => ({ x: (point.x - box.x) / box.width * 100, y: (point.y - box.y) / box.height * 100 }));
          const canvas = document.createElement("canvas"), context = canvas.getContext("2d");
          if (!context) { onLayoutStatus?.("error"); return; }
          const maxFontSize = Math.max(1, image.clientWidth * box.fontSize / 100);
          const next = fitCaptionText({ text, points, width, height, maxFontSize, locale,
            measure: (value, size) => { context.font = `${box.bold ? 700 : 400} ${size}px ${CAPTION_FONT}`; return context.measureText(value).width; } });
          setLayout(next);
          onLayoutStatus?.(!text.trim() ? "empty" : !next.fits || next.fontSize < maxFontSize * 0.45 ? "insufficient" : "fits");
        } catch {
          onLayoutStatus?.("error");
        }
      });
    };
    const observer = new ResizeObserver(fit); observer.observe(image); observer.observe(element); fit();
    const fonts = document.fonts;
    void fonts?.ready.then(fit);
    fonts?.addEventListener("loadingdone", fit);
    return () => { observer.disconnect(); fonts?.removeEventListener("loadingdone", fit); cancelAnimationFrame(frame); };
  }, [box, box.x, box.y, box.width, box.height, box.fontSize, box.bold, pointKey, text, locale, onLayoutStatus]);
  const polygon = captionPolygonForBox(box).map(point => `${Math.max(0, Math.min(100, (point.x - box.x) / box.width * 100))}% ${Math.max(0, Math.min(100, (point.y - box.y) / box.height * 100))}%`).join(",");
  return <div ref={area} style={{ position: "absolute", left: `${box.x}%`, top: `${box.y}%`, width: `${box.width}%`, height: `${box.height}%`, overflow: "hidden", clipPath: `polygon(${polygon})`, boxSizing: "border-box", color: box.color, fontFamily: CAPTION_FONT, fontWeight: box.bold ? 700 : 400, textAlign: "center", lineHeight: 1.25, whiteSpace: "pre-wrap" }} aria-label={text}>
    {layout.lines.map((line, index) => <span key={`${index}-${line.text}`} style={{ position: "absolute", left: `${line.left}%`, top: `${line.top}px`, width: `${line.width}%`, height: `${line.height}px`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: `${layout.fontSize}px`, lineHeight: 1.25, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "clip" }}>{line.text}</span>)}
  </div>;
}
