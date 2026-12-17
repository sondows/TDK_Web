"use client";

import { useState, type FormEvent } from "react";
import { readJsonResponse } from "@/lib/api-response";
import { parseQrOrderSettings, type QrOrderSettings, type QrOrderTimeMode } from "@/lib/qr-order-settings-model";

const timeModes: Array<{ value: QrOrderTimeMode; label: string; description: string }> = [
  { value: "MANUAL", label: "수동 설정", description: "관리자가 QR 주문 허용 여부를 직접 설정합니다." },
  { value: "BUSINESS_HOURS", label: "영업시간 연동", description: "기존 매장 영업시간을 기준으로 운영합니다." },
  { value: "SCHEDULED", label: "지정 시간 운영", description: "매일 같은 지정 시간에 QR 주문을 운영합니다. 종료 시간이 시작 시간보다 이르면 다음 날까지 운영합니다." },
];

function SettingSwitch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  return <button aria-checked={checked} aria-label={label} className={`relative inline-flex min-h-11 min-w-24 items-center justify-center rounded-full px-4 text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-wait disabled:opacity-50 ${checked ? "bg-blue-700 text-white" : "bg-slate-200 text-slate-700"}`} disabled={disabled} onClick={() => onChange(!checked)} role="switch" type="button">
    {checked ? "ON · 허용" : "OFF · 중지"}
  </button>;
}

export default function QrOrderSettingsEditor({ initialSettings }: { initialSettings: QrOrderSettings }) {
  const [timeMode, setTimeMode] = useState(initialSettings.timeMode);
  const [manualEnabled, setManualEnabled] = useState(initialSettings.manualEnabled);
  const [startTime, setStartTime] = useState(initialSettings.startTime);
  const [endTime, setEndTime] = useState(initialSettings.endTime);
  const [authEnabled, setAuthEnabled] = useState(initialSettings.authEnabled);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  function changed<T>(setter: (value: T) => void, value: T) {
    setter(value);
    setStatus("");
    setError("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setStatus("");
    setError("");
    const parsed = parseQrOrderSettings({ timeMode, manualEnabled, startTime, endTime, authEnabled });
    if (!parsed.success) { setError(parsed.message); return; }

    setBusy(true);
    try {
      const response = await fetch("/api/admin/qr-order-settings", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.settings),
      });
      const result = await readJsonResponse(response, response.url, "QR 주문 운영 설정 저장") as {
        settings?: QrOrderSettings; message?: string;
      };
      if (!response.ok || !result.settings) throw new Error(result.message ?? "QR 주문 운영 설정을 저장하지 못했습니다.");
      setTimeMode(result.settings.timeMode);
      setManualEnabled(result.settings.manualEnabled);
      setStartTime(result.settings.startTime);
      setEndTime(result.settings.endTime);
      setAuthEnabled(result.settings.authEnabled);
      setStatus("QR 주문 운영 설정을 저장했습니다.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "QR 주문 운영 설정을 저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  const fieldClass = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900";
  return <form className="space-y-4" onSubmit={save}>
    <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">저장한 설정은 다음 고객 QR 주문 요청부터 적용됩니다. 고객은 주문 가능 시간 외에도 메뉴와 주문내역을 볼 수 있습니다.</p>
    <section aria-labelledby="qr-order-time-heading" className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-bold text-slate-900" id="qr-order-time-heading">QR 주문 가능 시간</h2>
      <fieldset className="grid gap-2 sm:grid-cols-3" disabled={busy}>
        <legend className="sr-only">QR 주문 운영 방식</legend>
        {timeModes.map(mode => <label className={`flex min-h-24 cursor-pointer gap-3 rounded-xl border p-3 ${timeMode === mode.value ? "border-blue-600 bg-blue-50" : "border-slate-200 bg-white"}`} key={mode.value}>
          <input checked={timeMode === mode.value} className="mt-1 size-4 accent-blue-700" name="qr-order-time-mode" onChange={() => changed(setTimeMode, mode.value)} type="radio" value={mode.value} />
          <span><span className="block text-sm font-bold text-slate-900">{mode.label}</span><span className="mt-1 block text-xs leading-5 text-slate-600">{mode.description}</span></span>
        </label>)}
      </fieldset>
      {timeMode === "MANUAL" && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
        <div><h3 className="text-sm font-bold text-slate-800">QR 주문 허용</h3><p className="mt-1 text-xs text-slate-600">영업시간과 관계없이 관리자가 직접 허용 여부를 정합니다.</p></div>
        <SettingSwitch checked={manualEnabled} disabled={busy} label="QR 주문 허용" onChange={value => changed(setManualEnabled, value)} />
      </div>}
      {timeMode === "BUSINESS_HOURS" && <p className="rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-700">등록된 영업시간과 브레이크타임에 맞춰 QR 주문을 자동으로 허용합니다.</p>}
      {timeMode === "SCHEDULED" && <div className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
        <label className="block space-y-1 text-sm font-semibold text-slate-700">시작 시간<input className={fieldClass} disabled={busy} onChange={event => changed(setStartTime, event.target.value)} required type="time" value={startTime} /></label>
        <span aria-hidden="true" className="hidden pb-3 text-slate-500 sm:block">~</span>
        <label className="block space-y-1 text-sm font-semibold text-slate-700">종료 시간<input className={fieldClass} disabled={busy} onChange={event => changed(setEndTime, event.target.value)} required type="time" value={endTime} /></label>
        <p className="text-xs leading-5 text-slate-600 sm:col-span-3">예: 18:00 ~ 02:00은 다음 날 새벽 2시까지 운영합니다. 시작과 종료가 같은 시간은 저장할 수 없습니다.</p>
      </div>}
    </section>

    <section aria-labelledby="qr-order-auth-heading" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <div><h2 className="text-lg font-bold text-slate-900" id="qr-order-auth-heading">주문인증 사용</h2><p className="mt-1 text-sm text-slate-600">사용하면 이용 회차의 최초 주문에 TV 2자리 인증이 필요합니다. HOS 직원 승인은 두 설정에서 모두 진행됩니다.</p></div>
      <SettingSwitch checked={authEnabled} disabled={busy} label="주문인증 사용" onChange={value => changed(setAuthEnabled, value)} />
    </section>

    <div className="flex flex-wrap items-center gap-3">
      <button className="min-h-11 rounded-xl bg-blue-700 px-5 font-bold text-white disabled:cursor-wait disabled:opacity-50" disabled={busy} type="submit">{busy ? "저장 중…" : "저장"}</button>
      {status && <p className="text-sm text-green-800" role="status">{status}</p>}
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
    </div>
  </form>;
}
