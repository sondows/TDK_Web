"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import QrAuthGuidePanel from "@/app/qr/QrAuthGuidePanel";
import { readJsonResponse } from "@/lib/api-response";
import { DEFAULT_QR_AUTH_GUIDE, parseQrAuthCodeValiditySeconds, QR_AUTH_CODE_VALIDITY_MAX_SECONDS,
  DEFAULT_TV_QR_AUTH_CODE_DISPLAY, parseQrTvAuthCodeColor, parseQrTvAuthCodeOutlineWidth,
  QR_AUTH_GUIDE_MESSAGE_MAX, QR_AUTH_GUIDE_TITLE_MAX, QR_TV_AUTH_CODE_OUTLINE_WIDTH_MAX,
  type QrAuthGuideSettings, type TvQrAuthCodeDisplaySettings } from "@/lib/qr-auth-guide-model";

export default function QrAuthGuideEditor({ initialGuide, initialTvAuthCodeDisplay }: {
  initialGuide: QrAuthGuideSettings; initialTvAuthCodeDisplay: TvQrAuthCodeDisplaySettings;
}) {
  const [guide, setGuide] = useState(initialGuide);
  const [title, setTitle] = useState(initialGuide.title);
  const [message, setMessage] = useState(initialGuide.message);
  const [validitySeconds, setValiditySeconds] = useState(String(initialGuide.validitySeconds));
  const [tvAuthCodeTextColor, setTvAuthCodeTextColor] = useState(initialTvAuthCodeDisplay.textColor);
  const [tvAuthCodeOutlineColor, setTvAuthCodeOutlineColor] = useState(initialTvAuthCodeDisplay.outlineColor);
  const [tvAuthCodeOutlineWidth, setTvAuthCodeOutlineWidth] = useState(String(initialTvAuthCodeDisplay.outlineWidth));
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  function resetFile() {
    setPhoto(null);
    setPreviewUrl(null);
    if (input.current) input.current.value = "";
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setStatus("");
    setError("");
    if (parseQrAuthCodeValiditySeconds(validitySeconds) === null) {
      setError(`인증번호 유효시간은 1~${QR_AUTH_CODE_VALIDITY_MAX_SECONDS}초 사이의 정수로 입력해 주세요.`);
      return;
    }
    const textColor = parseQrTvAuthCodeColor(tvAuthCodeTextColor);
    const outlineColor = parseQrTvAuthCodeColor(tvAuthCodeOutlineColor);
    const outlineWidth = parseQrTvAuthCodeOutlineWidth(tvAuthCodeOutlineWidth);
    if (!textColor) { setError("TV 인증번호 글자색을 #RRGGBB 형식으로 입력해 주세요."); return; }
    if (!outlineColor) { setError("TV 인증번호 테두리색을 #RRGGBB 형식으로 입력해 주세요."); return; }
    if (outlineWidth === null) { setError(`TV 인증번호 테두리 두께는 0~${QR_TV_AUTH_CODE_OUTLINE_WIDTH_MAX}px 정수로 입력해 주세요.`); return; }
    setBusy(true);
    try {
      const body = new FormData();
      body.set("title", title);
      body.set("message", message);
      body.set("validitySeconds", validitySeconds);
      body.set("tvAuthCodeTextColor", textColor);
      body.set("tvAuthCodeOutlineColor", outlineColor);
      body.set("tvAuthCodeOutlineWidth", String(outlineWidth));
      body.set("photoAction", photo ? "replace" : removePhoto ? "remove" : "keep");
      if (photo) body.set("photo", photo);
      const response = await fetch("/api/admin/qr-auth-guide", { method: "PUT", body });
      const result = await readJsonResponse(response, response.url, "QR 인증 안내 저장") as {
        guide?: QrAuthGuideSettings & { tvAuthCodeDisplay: TvQrAuthCodeDisplaySettings }; message?: string;
      };
      if (!response.ok || !result.guide) throw new Error(result.message ?? "인증 안내를 저장하지 못했습니다.");
      setGuide(result.guide);
      setTitle(result.guide.title);
      setMessage(result.guide.message);
      setValiditySeconds(String(result.guide.validitySeconds));
      setTvAuthCodeTextColor(result.guide.tvAuthCodeDisplay.textColor);
      setTvAuthCodeOutlineColor(result.guide.tvAuthCodeDisplay.outlineColor);
      setTvAuthCodeOutlineWidth(String(result.guide.tvAuthCodeDisplay.outlineWidth));
      resetFile();
      setRemovePhoto(false);
      setStatus("저장했습니다.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "인증 안내를 저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  const imageUrl = previewUrl ?? (removePhoto ? null : guide.imageUrl);
  const fieldClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
  const previewTextColor = parseQrTvAuthCodeColor(tvAuthCodeTextColor) ?? DEFAULT_TV_QR_AUTH_CODE_DISPLAY.textColor;
  const previewOutlineColor = parseQrTvAuthCodeColor(tvAuthCodeOutlineColor) ?? DEFAULT_TV_QR_AUTH_CODE_DISPLAY.outlineColor;
  const previewOutlineWidth = parseQrTvAuthCodeOutlineWidth(tvAuthCodeOutlineWidth) ?? DEFAULT_TV_QR_AUTH_CODE_DISPLAY.outlineWidth;
  return <div className="grid items-start gap-4 lg:grid-cols-2">
    <form className="space-y-4 rounded-xl border border-slate-200 bg-white p-4" onSubmit={save}>
      <fieldset className="space-y-4" disabled={busy}>
        <label className="block space-y-1 text-sm font-semibold">모달 제목
          <input className={fieldClass} maxLength={QR_AUTH_GUIDE_TITLE_MAX} onChange={event => setTitle(event.target.value)} required value={title} />
        </label>
        <label className="block space-y-1 text-sm font-semibold">안내 문구
          <textarea className={fieldClass} maxLength={QR_AUTH_GUIDE_MESSAGE_MAX} onChange={event => setMessage(event.target.value)} required rows={3} value={message} />
        </label>
        <label className="block space-y-1 text-sm font-semibold">인증번호 유효시간 (초)
          <input className={fieldClass} inputMode="numeric"
            onChange={event => { if (/^[0-9]*$/.test(event.target.value)) setValiditySeconds(event.target.value); }}
            pattern="[0-9]+" required value={validitySeconds} />
        </label>
        <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-sm font-bold">TV 인증번호 표시 설정</legend>
          <label className="block space-y-1 text-sm font-semibold">숫자 글자색
            <span className="flex gap-2">
              <input aria-label="숫자 글자색 선택" className="h-10 w-14 shrink-0 rounded border border-slate-300 p-1" onChange={event => setTvAuthCodeTextColor(event.target.value.toUpperCase())} type="color" value={parseQrTvAuthCodeColor(tvAuthCodeTextColor) ?? DEFAULT_TV_QR_AUTH_CODE_DISPLAY.textColor} />
              <input aria-label="숫자 글자색 HEX" autoCapitalize="characters" className={fieldClass} maxLength={7} onChange={event => setTvAuthCodeTextColor(event.target.value.toUpperCase())} pattern="#[0-9A-Fa-f]{6}" placeholder="#FFFFFF" required spellCheck={false} value={tvAuthCodeTextColor} />
            </span>
          </label>
          <label className="block space-y-1 text-sm font-semibold">숫자 테두리색
            <span className="flex gap-2">
              <input aria-label="숫자 테두리색 선택" className="h-10 w-14 shrink-0 rounded border border-slate-300 p-1" onChange={event => setTvAuthCodeOutlineColor(event.target.value.toUpperCase())} type="color" value={parseQrTvAuthCodeColor(tvAuthCodeOutlineColor) ?? DEFAULT_TV_QR_AUTH_CODE_DISPLAY.outlineColor} />
              <input aria-label="숫자 테두리색 HEX" autoCapitalize="characters" className={fieldClass} maxLength={7} onChange={event => setTvAuthCodeOutlineColor(event.target.value.toUpperCase())} pattern="#[0-9A-Fa-f]{6}" placeholder="#000000" required spellCheck={false} value={tvAuthCodeOutlineColor} />
            </span>
          </label>
          <label className="block space-y-1 text-sm font-semibold">숫자 테두리 두께 ({QR_TV_AUTH_CODE_OUTLINE_WIDTH_MAX}px 이하)
            <input aria-label="숫자 테두리 두께 조절" className="w-full accent-blue-700" max={QR_TV_AUTH_CODE_OUTLINE_WIDTH_MAX} min={0} onChange={event => setTvAuthCodeOutlineWidth(event.target.value)} step={1} type="range" value={parseQrTvAuthCodeOutlineWidth(tvAuthCodeOutlineWidth) ?? 0} />
            <span className="flex items-center gap-2"><input aria-label="숫자 테두리 두께(px)" className={`${fieldClass} max-w-28`} inputMode="numeric" maxLength={2} onChange={event => { if (/^[0-9]*$/.test(event.target.value)) setTvAuthCodeOutlineWidth(event.target.value); }} pattern="(?:[0-9]|1[0-6])" placeholder="6" required value={tvAuthCodeOutlineWidth} /><span className="text-sm font-normal text-slate-600">px</span></span>
          </label>
          <button className="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={() => {
            setTvAuthCodeTextColor(DEFAULT_TV_QR_AUTH_CODE_DISPLAY.textColor);
            setTvAuthCodeOutlineColor(DEFAULT_TV_QR_AUTH_CODE_DISPLAY.outlineColor);
            setTvAuthCodeOutlineWidth(String(DEFAULT_TV_QR_AUTH_CODE_DISPLAY.outlineWidth));
          }} type="button">기본값 복원</button>
        </fieldset>
        <label className="block space-y-1 text-sm font-semibold">안내 사진
          <input accept="image/jpeg,image/png,image/webp" className={fieldClass} onChange={event => {
            const file = event.target.files?.[0];
            if (!file) return;
            setPhoto(file);
            setPreviewUrl(URL.createObjectURL(file));
            setRemovePhoto(false);
          }} ref={input} type="file" />
        </label>
        <p className="text-xs text-slate-600">JPG, PNG, WebP · 최대 10MB</p>
        {imageUrl && <button className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm" onClick={() => {
          resetFile();
          setRemovePhoto(true);
        }} type="button">사진 삭제</button>}
        <div><button className="min-h-11 rounded-lg bg-blue-700 px-5 font-semibold text-white disabled:opacity-50" type="submit">{busy ? "저장 중…" : "저장"}</button></div>
      </fieldset>
      {status && <p className="text-sm text-green-800" role="status">{status}</p>}
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
    </form>
    <section aria-label="고객 인증창 미리보기" className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-4">
      <p className="mb-3 text-sm font-semibold text-slate-600">고객 인증창 미리보기</p>
      <QrAuthGuidePanel guide={{ title: title.trim() || DEFAULT_QR_AUTH_GUIDE.title, message: message.trim() || DEFAULT_QR_AUTH_GUIDE.message, imageUrl }} />
      <section aria-label="TV 인증번호 미리보기" className="mt-5">
        <p className="mb-2 text-sm font-semibold text-slate-600">TV 인증번호 미리보기</p>
        <div className="grid aspect-video w-full place-items-center overflow-hidden rounded-lg bg-neutral-950" style={{ containerType: "size" }}>
          <span className="font-black leading-none tabular-nums" style={{ color: previewTextColor, fontSize: "min(95cqh, 54cqw)", WebkitTextStroke: `${previewOutlineWidth}px ${previewOutlineColor}` }}>37</span>
        </div>
      </section>
    </section>
  </div>;
}
