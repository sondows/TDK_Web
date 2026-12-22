"use client";
import { useEffect, useRef, useState } from "react";
import { readJsonResponse } from "@/lib/api-response";
import { DEFAULT_ASSISTANT_POLICY, validAssistantPolicy, type AssistantPolicy } from "@/lib/ai-assistant-policy-model";

const endpoint = "/api/admin/ai/assistant-policy";
const limitFields = [
  { label: "테이블 QR 고객", count: "tableLimit", unlimited: "tableUnlimited" },
  { label: "외부 메뉴 고객", count: "externalLimit", unlimited: "externalUnlimited" },
  { label: "직원 (서울 날짜 기준)", count: "staffDailyLimit", unlimited: "staffUnlimited" },
] as const;
const responseFields = [
  { label: "최대 질문 길이 (자)", key: "maxQuestionChars", min: 1, max: 10000 },
  { label: "이전 대화 (쌍)", key: "historyPairs", min: 0, max: 50 },
  { label: "전체 입력 데이터 (바이트)", key: "maxInputBytes", min: 1024, max: 1000000 },
  { label: "최대 출력 토큰", key: "maxOutputTokens", min: 1, max: 32768 },
] as const;
type Payload = { success: boolean; policy: AssistantPolicy; translationMaxOutputTokens: number; sharedOutput: boolean; enforcement: string };
type Section = "limits" | "response" | "customerRole" | "staffRole";
const card = "min-w-0 rounded-xl border border-slate-200 p-3 sm:p-4";
const inputClass = "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-300 px-2";
const button = "min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50";
const saveButton = "min-h-10 rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white disabled:opacity-50";

export default function AiAssistantPolicySettings() {
  const [saved, setSaved] = useState<Payload | null>(null);
  const [draft, setDraft] = useState<AssistantPolicy | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ section: Section | "load"; text: string; error: boolean } | null>(null);
  const lock = useRef(false);
  async function read(signal?: AbortSignal) {
    const response = await fetch(endpoint, { cache: "no-store", signal });
    const payload = await readJsonResponse(response, response.url, "AI 정책") as Payload;
    if (!response.ok || !payload.success || !validAssistantPolicy(payload.policy)) throw new Error("AI 설정을 불러오지 못했습니다.");
    return payload;
  }
  useEffect(() => {
    const controller = new AbortController();
    void read(controller.signal).then(payload => {
      if (!controller.signal.aborted) { setSaved(payload); setDraft(payload.policy); }
    }).catch(() => {
      if (!controller.signal.aborted) setMessage({ section: "load", text: "AI 정책을 불러오지 못했습니다.", error: true });
    });
    return () => controller.abort();
  }, []);
  async function reload(section?: Section) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const payload = await read();
      if (section && saved && payload.policy.revision !== saved.policy.revision) {
        throw new Error("다른 관리자가 설정을 변경했습니다. 정책 전체를 다시 불러와 주세요.");
      }
      setSaved(payload);
      // Keep other unsaved fields when the administrator reloads one role.
      setDraft(current => section && current
        ? { ...current, revision: payload.policy.revision, ...(section === "customerRole" ? { customerRole: payload.policy.customerRole } : { staffRole: payload.policy.staffRole, staffGeneralQuestions: payload.policy.staffGeneralQuestions }) }
        : payload.policy);
      setMessage(null);
    } catch (error) {
      setMessage({ section: section ?? "load", text: error instanceof Error ? error.message : "AI 정책을 불러오지 못했습니다.", error: true });
    } finally { lock.current = false; setBusy(false); }
  }
  function edit<K extends keyof AssistantPolicy>(key: K, value: AssistantPolicy[K]) {
    setDraft(current => current ? { ...current, [key]: value } : current);
  }
  async function save(section: Section, restore = false) {
    if (!saved || !draft || lock.current) return;
    const policy = { ...saved.policy };
    if (section === "limits") {
      for (const field of limitFields) { policy[field.count] = draft[field.count]; policy[field.unlimited] = draft[field.unlimited]; }
    } else if (section === "response") {
      for (const field of responseFields) policy[field.key] = draft[field.key];
    } else {
      if (restore && !window.confirm("이 역할을 기본 역할로 복원하고 저장하시겠습니까?")) return;
      policy[section] = restore ? DEFAULT_ASSISTANT_POLICY[section] : draft[section];
      if (section === "staffRole" && !restore) policy.staffGeneralQuestions = draft.staffGeneralQuestions;
    }
    if (!validAssistantPolicy(policy)) {
      setMessage({ section, text: "입력값 및 역할 내용의 허용 범위를 확인해 주세요.", error: true });
      return;
    }
    lock.current = true; setBusy(true); setMessage(null);
    try {
      const response = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ policy, restoreDefaults: false, confirmRestore: false, preserveOutputLimit: section !== "response" }) });
      const payload = await readJsonResponse(response, response.url, "AI 정책 저장") as Payload;
      if (response.status === 409) throw new Error("다른 관리자가 설정을 변경했습니다. 최신 설정을 불러온 뒤 다시 저장해 주세요.");
      if (!response.ok || !payload.success || !validAssistantPolicy(payload.policy)) throw new Error("설정을 저장하지 못했습니다.");
      const persisted = payload.policy;
      setSaved(payload);
      setDraft(current => {
        if (!current) return persisted;
        const next = { ...current, revision: persisted.revision };
        if (section === "limits") {
          for (const field of limitFields) { next[field.count] = persisted[field.count]; next[field.unlimited] = persisted[field.unlimited]; }
        } else if (section === "response") {
          for (const field of responseFields) next[field.key] = persisted[field.key];
        } else {
          next[section] = persisted[section];
          if (section === "staffRole") next.staffGeneralQuestions = persisted.staffGeneralQuestions;
        }
        return next;
      });
      setMessage({ section, text: restore ? "기본 역할을 복원했습니다." : "설정을 저장했습니다.", error: false });
    } catch (error) {
      setMessage({ section, text: error instanceof Error ? error.message : "설정을 저장하지 못했습니다.", error: true });
    } finally { lock.current = false; setBusy(false); }
  }
  function status(section: Section) {
    return message?.section === section && <p role={message.error ? "alert" : "status"} className={`mt-2 text-sm ${message.error ? "text-red-700" : "text-green-700"}`}>{message.text}</p>;
  }
  if (!saved || !draft) return <section className={`${card} xl:col-span-2`}>
    <h2 className="font-bold">질문 제한 · 응답 제한 · AI 역할 설정</h2>
    <p className="mt-2 text-sm" role={message?.error ? "alert" : "status"}>{message?.text ?? "불러오는 중…"}</p>
    {message?.error && <button type="button" className={button} disabled={busy} onClick={() => void reload()}>다시 불러오기</button>}
  </section>;
  return <>
    <section className={card}>
      <h2 className="font-bold">질문 횟수 제한</h2>
      <p className="mt-1 text-xs text-slate-600">무제한에서도 횟수를 기록하며, 제한 해제 시 저장된 값을 적용합니다. 0회는 질문 불가입니다.</p>
      <div className="mt-3 space-y-3">{limitFields.map(field => <div key={field.count} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
        <label className="min-w-0 text-sm">{field.label}<input type="number" className={`${inputClass} text-right`} min={0} max={2147483647} step={1}
          value={Number.isFinite(draft[field.count]) ? draft[field.count] : ""} disabled={busy}
          onChange={event => edit(field.count, event.target.value === "" ? NaN : Number(event.target.value))} /></label>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft[field.unlimited]} disabled={busy}
          onChange={event => edit(field.unlimited, event.target.checked)} />무제한</label>
      </div>)}</div>
      <p className="mt-2 text-xs text-slate-500">현재 적용 상태 {saved.enforcement === "NOT_ENFORCED" ? "서비스 미시행" : saved.enforcement}</p>
      <button type="button" className={`mt-3 ${saveButton}`} disabled={busy} onClick={() => void save("limits")}>질문 제한 저장</button>
      {status("limits")}
    </section>
    <section className={card}>
      <h2 className="font-bold">AI 응답 제한</h2>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">{responseFields.map(field =>
        <label key={field.key} className="min-w-0 text-sm">{field.label}<input type="number" className={`${inputClass} text-right`}
          min={field.min} max={field.max} step={1} disabled={busy} value={Number.isFinite(draft[field.key]) ? draft[field.key] : ""}
          onChange={event => edit(field.key, event.target.value === "" ? NaN : Number(event.target.value))} /></label>)}</div>
      <p className="mt-2 text-xs text-slate-600">입력 크기는 UTF-8 바이트 기준입니다. 최대 출력 토큰에는 모델에 따라 추론과 답변 토큰이 함께 포함됩니다.</p>
      {!saved.sharedOutput && saved.translationMaxOutputTokens !== saved.policy.maxOutputTokens && <p className="mt-1 text-xs text-slate-600">현재 기존 통역 출력 한도 {saved.translationMaxOutputTokens.toLocaleString("ko-KR")}토큰. 응답 제한을 저장하면 공통 출력 한도를 적용합니다.</p>}
      <button type="button" className={`mt-3 ${saveButton}`} disabled={busy} onClick={() => void save("response")}>응답 제한 저장</button>
      {status("response")}
    </section>
    <section className={`${card} xl:col-span-2`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">AI 역할 설정</h2>
        <button type="button" className={button} disabled={busy} onClick={() => { if (window.confirm("입력 중인 AI 정책을 최신 저장값으로 불러오시겠습니까?")) void reload(); }}>정책 다시 불러오기</button></div>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">{(["customerRole", "staffRole"] as const).map(role =>
        <div key={role} className="min-w-0">
          <label className="block text-sm font-semibold">{role === "customerRole" ? "고객용 AI 역할" : "직원용 AI 역할"}
            <textarea className={`${inputClass} min-h-48 text-sm font-normal`} rows={8} disabled={busy} value={draft[role]} onChange={event => edit(role, event.target.value)} /></label>
          {role === "staffRole" && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.staffGeneralQuestions} disabled={busy} onChange={event => edit("staffGeneralQuestions", event.target.checked)} />직원 일반 질문 허용</label>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={saveButton} disabled={busy} onClick={() => void save(role)}>역할 저장</button>
            <button type="button" className={button} disabled={busy} onClick={() => { if (window.confirm("이 역할의 최신 저장값을 불러오시겠습니까?")) void reload(role); }}>저장 내용 불러오기</button>
            <button type="button" className={button} disabled={busy} onClick={() => void save(role, true)}>기본 역할로 복원</button>
          </div>{status(role)}
        </div>)}</div>
      {message?.section === "load" && <p role="alert" className="mt-2 text-sm text-red-700">{message.text}</p>}
    </section>
  </>;
}
