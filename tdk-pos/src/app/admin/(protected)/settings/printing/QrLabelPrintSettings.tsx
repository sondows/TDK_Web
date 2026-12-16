"use client";

import QRCode from "qrcode";
import { createPortal } from "react-dom";
import { readJsonResponse } from "@/lib/api-response";
import { useEffect, useState } from "react";
import QrLabelArtwork from "@/app/admin/qr-codes/QrLabelArtwork";
import {
  DEFAULT_QR_LABEL_PRINT_SETTINGS,
  formatQrLabelOffset,
  QR_LABEL_MAX_OFFSET_TENTH_MM,
  qrLabelPrintCss,
  type QrLabelFormat,
  type QrLabelPrintSettings,
} from "@/lib/qr-label-print-model";

type SettingsResponse = { success?: boolean; settings?: QrLabelPrintSettings; message?: string };
const TEST_QR_URI = "https://example.com/qr-label-print-test";

export default function QrLabelPrintSettingsForm() {
  const [settings, setSettings] = useState<QrLabelPrintSettings>(DEFAULT_QR_LABEL_PRINT_SETTINGS);
  const [revision, setRevision] = useState(0);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const adjustment = settings.adjustments[settings.format];
  const printStyle = qrLabelPrintCss(settings.format);

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/qr-codes/print-settings", { cache: "no-store", credentials: "same-origin" })
      .then(async response => {
        const result = await readJsonResponse(response, response.url, "API request") as SettingsResponse;
        if (!response.ok || !result.success || !result.settings) throw new Error(result.message ?? "라벨 설정을 불러오지 못했습니다.");
        if (active) { setSettings(result.settings); setRevision(result.settings.revision); }
      })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "라벨 설정을 불러오지 못했습니다."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(TEST_QR_URI, { errorCorrectionLevel: "H", margin: 4, width: 800,
      color: { dark: "#000000", light: "#FFFFFF" } })
      .then(url => { if (active) setQrDataUrl(url); })
      .catch(() => { if (active) setError("테스트 QR 이미지를 생성하지 못했습니다."); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!printing || !qrDataUrl) return;
    const onAfterPrint = () => setPrinting(false);
    window.addEventListener("afterprint", onAfterPrint);
    const timer = window.setTimeout(() => window.print(), 100);
    return () => { window.clearTimeout(timer); window.removeEventListener("afterprint", onAfterPrint); };
  }, [printing, qrDataUrl]);

  const setOffset = (format: QrLabelFormat, axis: "xTenthMm" | "yTenthMm", value: number) => {
    setSettings(current => ({ ...current, adjustments: { ...current.adjustments,
      [format]: { ...current.adjustments[format], [axis]: value } } }));
  };

  const save = async () => {
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/admin/qr-codes/print-settings", { method: "PUT", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: { ...settings, revision }, revision }) });
      const result = await readJsonResponse(response, response.url, "API request") as SettingsResponse;
      if (!response.ok || !result.success || !result.settings) throw new Error(result.message ?? "라벨 설정을 저장하지 못했습니다.");
      setSettings(result.settings); setRevision(result.settings.revision); setMessage("라벨 출력 설정을 저장했습니다.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "라벨 설정을 저장하지 못했습니다."); }
    finally { setSaving(false); }
  };

  const formatOptions: Array<{ value: QrLabelFormat; title: string; description: string }> = [
    { value: "QR_ONLY", title: "QR코드만 출력", description: "QR 35×35mm · 테이블 번호 및 안내 문구 없음" },
    { value: "TABLE_NO", title: "테이블 번호 포함 출력", description: "QR 35×35mm · QR 아래에 No.10 표시" },
  ];

  return <>
    {printing && typeof document !== "undefined" && createPortal(<style>{printStyle}</style>, document.head)}
    {printing && typeof document !== "undefined" && createPortal(<QrLabelArtwork format={settings.format}
      xOffsetMm={adjustment.xTenthMm / 10} yOffsetMm={adjustment.yTenthMm / 10} qrDataUrl={qrDataUrl} tableNo="10" />, document.body)}
    <section className="mt-8 max-w-3xl rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-bold">테이블 QR 라벨 설정</h2>
        <p className="mt-1 text-sm text-slate-600">Xprinter XP-TT437B · 300 DPI · 40×40mm · 배율 100%</p></div>
      <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={saving || loading} onClick={() => void save()} type="button">
        {saving ? "저장 중…" : "설정 저장"}
      </button>
    </div>
    <fieldset className="mt-5 grid gap-3 sm:grid-cols-2" disabled={loading || saving}>
      <legend className="mb-2 text-sm font-semibold">출력 형식</legend>
      {formatOptions.map(option => <label className={`cursor-pointer rounded-lg border p-3 ${settings.format === option.value ? "border-blue-600 bg-blue-50" : "border-slate-200"}`} key={option.value}>
        <span className="flex items-center gap-2 font-semibold"><input checked={settings.format === option.value} name="qr-label-format" onChange={() => setSettings(current => ({ ...current, format: option.value }))} type="radio" value={option.value} />{option.title}</span>
        <span className="mt-1 block pl-6 text-xs text-slate-600">{option.description}</span>
      </label>)}
    </fieldset>

    <div className="mt-5 grid gap-5 sm:grid-cols-[minmax(0,1fr)_220px] sm:items-start">
      <div>
        <h3 className="text-sm font-semibold">현재 형식 위치 보정</h3>
        <p className="mt-1 text-xs text-slate-500">가로·세로를 각각 ±2.5mm까지 0.1mm 단위로 조정합니다. 다른 형식의 값은 별도로 보존됩니다.</p>
        {([ ["xTenthMm", "가로"], ["yTenthMm", "세로"] ] as const).map(([axis, label]) => <label className="mt-4 block text-sm" key={axis}>
          <span className="flex justify-between"><span>{label} 보정</span><strong>{formatQrLabelOffset(adjustment[axis])}mm</strong></span>
          <input aria-label={`${label} 위치 보정 (mm)`} className="mt-2 w-full accent-blue-700" max={QR_LABEL_MAX_OFFSET_TENTH_MM} min={-QR_LABEL_MAX_OFFSET_TENTH_MM} onChange={event => setOffset(settings.format, axis, Number(event.target.value))} step={1} type="range" value={adjustment[axis]} />
        </label>)}
        <p className="mt-4 text-xs text-slate-500">QR 안쪽에는 인식용 Quiet Zone이 포함됩니다. 미리보기는 선택한 형식과 보정값을 즉시 반영합니다.</p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <p className="text-sm font-semibold">인쇄 미리보기</p>
        <QrLabelArtwork format={settings.format} xOffsetMm={adjustment.xTenthMm / 10} yOffsetMm={adjustment.yTenthMm / 10} qrDataUrl={qrDataUrl} tableNo="10" preview />
        <button className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50" disabled={!qrDataUrl || printing} onClick={() => { setError(""); setPrinting(true); }} type="button">테스트 인쇄</button>
      </div>
    </div>
    <div aria-live="polite" className="mt-4 text-sm">
      {loading && <p className="text-slate-500">저장된 설정을 불러오는 중…</p>}
      {message && <p className="text-emerald-700">{message}</p>}
      {error && <p className="text-red-700" role="alert">{error}</p>}
      <p className="mt-2 text-xs text-slate-500">마지막 저장: {revision > 0 ? `revision ${revision}` : "기본값 · 아직 저장하지 않음"}</p>
    </div>
  </section>
  </>;
}
