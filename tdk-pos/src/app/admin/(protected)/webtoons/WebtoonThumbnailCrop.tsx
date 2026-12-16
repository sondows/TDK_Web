"use client";
import { useEffect, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";

export default function WebtoonThumbnailCrop({ file, onCancel, onApply }: { file: File; onCancel: () => void; onApply: (file: File) => Promise<void> }) {
  const [url, setUrl] = useState("");
  const [crop, setCrop] = useState({ x: 0, y: 0 }); const [zoom, setZoom] = useState(1); const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  useEffect(() => { const objectUrl = URL.createObjectURL(file); const timer = window.setTimeout(() => setUrl(objectUrl), 0); return () => { window.clearTimeout(timer); URL.revokeObjectURL(objectUrl); }; }, [file]);
  const apply = async () => {
    if (!area || !url || busy) return;
    setBusy(true); setError("");
    try {
      const image = new Image(); image.src = url; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = Math.round(area.width); canvas.height = Math.round(area.height);
      const context = canvas.getContext("2d"); if (!context) throw new Error("이미지를 자를 수 없습니다.");
      context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("이미지를 자를 수 없습니다.")), "image/webp", 0.94));
      await onApply(new File([blob], "thumbnail.webp", { type: "image/webp" }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "이미지를 적용하지 못했습니다."); }
    finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4"><section aria-modal="true" className="w-full max-w-xl rounded-xl bg-white p-4" role="dialog"><h2 className="font-bold">대표 이미지 자르기</h2><div className="relative mt-3 h-[50vh] bg-slate-900">{url && <Cropper image={url} crop={crop} zoom={zoom} aspect={16 / 10} onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={(_, pixels) => setArea(pixels)} />}</div><label className="mt-3 flex gap-3">확대<input className="flex-1" type="range" min={1} max={3} step={0.01} value={zoom} onChange={event => setZoom(Number(event.target.value))} /></label>{error && <p className="text-sm text-red-700" role="alert">{error}</p>}<div className="mt-3 flex justify-end gap-2"><button className="rounded border px-3 py-2" disabled={busy} onClick={onCancel} type="button">취소</button><button className="rounded bg-blue-700 px-3 py-2 text-white" disabled={busy || !area} onClick={() => void apply()} type="button">적용</button></div></section></div>;
}
