"use client";

import { readJsonResponse } from "@/lib/api-response";
import { useEffect, useState } from "react";
import { HOS_PERSON_SETTING_MAX_LENGTHS, HOS_PERSON_SETTINGS_DEFAULTS, normalizeHosPersonSettings, type HosPersonSettings } from "@/lib/hos-person-settings";

type SettingsResponse = { success?: boolean; settings?: unknown; message?: string };

async function fetchSettings(signal?: AbortSignal): Promise<HosPersonSettings> {
  const response = await fetch("/api/admin-center/hos/person-settings", { cache: "no-store", signal });
  const result = await readJsonResponse(response, response.url, "인원설정 조회") as SettingsResponse;
  const settings = normalizeHosPersonSettings(result.settings);
  if (!response.ok || !result.success || !settings) throw new Error(result.message || "인원설정을 불러오지 못했습니다.");
  return settings;
}

export default function HosPersonSettingsForm() {
  const [settings, setSettings] = useState<HosPersonSettings>(HOS_PERSON_SETTINGS_DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetchSettings(controller.signal).then(setSettings).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "인원설정을 불러오지 못했습니다.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  function update(key: keyof HosPersonSettings, value: string) {
    setSettings(current => ({ ...current, [key]: value }));
    setMessage("");
    setError("");
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || saving) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const normalized = normalizeHosPersonSettings(settings);
      if (!normalized) throw new Error("각 항목을 공백 없이 지정된 글자 수 이내로 입력해 주세요.");
      const response = await fetch("/api/admin-center/hos/person-settings", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: normalized }),
      });
      const result = await readJsonResponse(response, response.url, "인원설정 저장") as SettingsResponse;
      const saved = normalizeHosPersonSettings(result.settings);
      if (!response.ok || !result.success || !saved) throw new Error(result.message || "인원설정을 저장하지 못했습니다.");
      setSettings(saved);
      setMessage("인원설정을 저장했습니다.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "인원설정을 저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  const fields: Array<{ legend: string; values: Array<{ key: keyof HosPersonSettings; label: string }> }> = [
    { legend: "성인 설정", values: [
      { key: "adultLabel", label: "성인 명칭" }, { key: "adultAgeGuidance", label: "성인 연령 안내" },
    ] },
    { legend: "아동 설정", values: [
      { key: "childLabel", label: "아동 명칭" }, { key: "childAgeGuidance", label: "아동 연령 안내" },
    ] },
  ];

  return <form className="max-w-3xl space-y-5" onSubmit={save}>
    {fields.map(group => <fieldset className="rounded-xl border border-slate-200 bg-white p-4" key={group.legend}>
      <legend className="px-1 text-base font-bold text-slate-800">{group.legend}</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        {group.values.map(field => <label className="block min-w-0 text-sm font-semibold text-slate-700" key={field.key}>
          <span>{field.label}</span>
          <input aria-label={field.label} autoComplete="off" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
            disabled={loading || saving} maxLength={HOS_PERSON_SETTING_MAX_LENGTHS[field.key]} onChange={event => update(field.key, event.target.value)}
            type="text" value={settings[field.key]} />
          <span className="mt-1 block text-right text-xs font-normal text-slate-500">최대 {HOS_PERSON_SETTING_MAX_LENGTHS[field.key]}자</span>
        </label>)}
      </div>
    </fieldset>)}
    {error && <p className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700" role="alert">{error}</p>}
    {message && <p className="rounded-lg bg-green-50 p-3 text-sm font-semibold text-green-700" role="status">{message}</p>}
    <div className="flex justify-end">
      <button className="min-h-11 min-w-24 rounded-lg bg-blue-700 px-5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50" disabled={loading || saving} type="submit">
        {loading ? "불러오는 중" : saving ? "저장 중" : "저장"}
      </button>
    </div>
  </form>;
}
