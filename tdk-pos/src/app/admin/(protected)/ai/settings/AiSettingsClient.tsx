"use client";
import { useEffect, useRef, useState } from "react";
import { readJsonResponse } from "@/lib/api-response";
import { AI_DEFAULTS, AI_COST_KEYS, AI_NUMBER_RANGES, AI_OPTIONAL_NUMBER_RANGES, type AiSettings, type AiSettingKey } from "@/lib/ai-settings-model";
import AiCostSummary from "./AiCostSummary";

type Field = { key: AiSettingKey; label: string; kind: "toggle" | "number" | "cost" | "model"; unit?: string };
const groups: Array<{ title: string; fields: Field[] }> = [
  { title: "서비스 사용 설정", fields: [
    { key: "orderEnabled", label: "AI 주문 도우미", kind: "toggle" }, { key: "translationEnabled", label: "양방향 통역", kind: "toggle" },
    { key: "entranceEnabled", label: "입구 QR AI 도우미", kind: "toggle" }, { key: "tableEnabled", label: "테이블 QR AI 도우미", kind: "toggle" }] },
  { title: "AI 모델 설정", fields: [{ key: "orderModel", label: "주문 도우미 모델", kind: "model" }, { key: "translationModel", label: "통역 모델", kind: "model" }] },
  { title: "고객 이용 횟수 설정", fields: [
    { key: "entranceLimit", label: "입구 QR 이용 횟수", kind: "number", unit: "회" }, { key: "tableLimit", label: "테이블 QR 이용 횟수", kind: "number", unit: "회" },
    { key: "customerOrderLimit", label: "고객별 메뉴도우미 이용 횟수", kind: "number", unit: "회" }, { key: "customerTranslationLimit", label: "고객별 통역 이용 횟수", kind: "number", unit: "회" },
    { key: "customerChars", label: "고객 메시지 최대 글자 수", kind: "number", unit: "자" }, { key: "staffChars", label: "직원 메시지 최대 글자 수", kind: "number", unit: "자" }] },
  { title: "응답 제한 설정", fields: [
    { key: "orderTokens", label: "주문 도우미 최대 출력", kind: "number", unit: "토큰" }, { key: "translationTokens", label: "통역 최대 출력", kind: "number", unit: "토큰" },
    { key: "orderTimeout", label: "주문 도우미 제한 시간", kind: "number", unit: "초" }, { key: "translationTimeout", label: "통역 제한 시간", kind: "number", unit: "초" }] },
  { title: "채팅 기록 관리", fields: [{ key: "retentionDays", label: "채팅 내역 보관 기간", kind: "number", unit: "일" }, { key: "adminHistoryEnabled", label: "관리자 채팅 조회 허용", kind: "toggle" }] },
  { title: "표시 환율", fields: [{ key: "exchangeRateWon", label: "1 USD 기준 환율", kind: "number", unit: "원" }] },
];
type Model = { id: string; name: string; inputUsd: string | null; cachedInputUsd: string | null; cacheStatus: string | null; outputUsd: string | null;
  verifiedAt: string | null; conditions: string | null; source: string | null; orderSelectable: boolean; translationSelectable: boolean;
  orderReasons: string[]; translationReasons: string[] };
type State = { settings: AiSettings; revision: number; apiReady: boolean; updatedAt: string | null; updatedByName: string | null;
  adminSettings: { enabled: boolean; descriptionModel: string | null; translationModel: string | null; descriptionEnabled: boolean; translationEnabled: boolean };
  modelCatalog: { configured: boolean; catalog: { ids: string[]; checkedAt: string } | null }; modelOptions: Model[] };
type Payload = Partial<State> & { success?: boolean; message?: string };
const endpoint = "/api/admin/ai/settings";
const reasonText: Record<string,string> = { ADMIN_APPROVAL_REQUIRED:"관리자 승인 필요", API_ACCESS_UNCONFIRMED:"API 접근 미확인",
  TEXT_SUPPORT_UNCONFIRMED:"텍스트 생성 지원 미확인", PRICE_UNCONFIRMED:"가격 미확인", SAFETY_CAPS_UNSET:"안전 상한 미설정",
  PRICE_CAP_EXCEEDED:"가격 상한 초과", MODEL_SHUTDOWN:"지원 종료", PRICE_CONDITIONS_UNCONFIRMED:"가격 조건 미확인" };

export default function AiSettingsClient() {
  const [state, setState] = useState<State | null>(null);
  const [draft, setDraft] = useState<AiSettings>({ ...AI_DEFAULTS });
  const [adminDraft, setAdminDraft] = useState<{descriptionEnabled:boolean;translationEnabled:boolean;descriptionModel:string|null;translationModel:string|null}>({ descriptionEnabled: false, translationEnabled: false, descriptionModel:null, translationModel:null });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(async response => {
      const payload = await readJsonResponse(response, response.url, "AI 설정") as Payload;
      if (!response.ok || !payload.success) throw new Error(payload.message || "설정을 불러오지 못했습니다.");
      if (!controller.signal.aborted) setState(payload as State);
    }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "설정을 불러오지 못했습니다."); });
    return () => controller.abort();
  }, []);
  const close = () => { if (!lock.current) { setOpen(false); setError(""); } };
  async function save() {
    if (!state || lock.current) return;
    lock.current = true; setBusy(true); setError(""); setConflict(false);
    try {
      const response = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: draft, revision: state.revision, adminOptions: adminDraft }) });
      const payload = await readJsonResponse(response, response.url, "AI 설정") as Payload;
      if (!response.ok || !payload.success) { setConflict(response.status === 409); throw new Error(payload.message || "설정을 저장하지 못했습니다."); }
      setState({ ...state, ...payload } as State); setOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "설정을 저장하지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function reload() {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const payload = await readJsonResponse(response, response.url, "AI 설정") as Payload;
      if (!response.ok || !payload.success) throw new Error(payload.message || "설정을 불러오지 못했습니다.");
      const latest = payload as State; setState(latest); setDraft({ ...latest.settings }); setAdminDraft({ descriptionEnabled: latest.adminSettings.descriptionEnabled, translationEnabled: latest.adminSettings.translationEnabled, descriptionModel:latest.adminSettings.descriptionModel, translationModel:latest.adminSettings.translationModel }); setConflict(false); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "설정을 불러오지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function refreshModels() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/security/openai/test", { method: "POST" });
      const result = await readJsonResponse(response, response.url, "모델 목록") as { success?: boolean; status?: string; message?: string };
      if (!response.ok || !result.success) throw new Error(result.message || "모델 목록을 새로고침하지 못했습니다. 기존 설정은 유지됩니다.");
      const refreshed = await fetch(endpoint, { cache: "no-store" });
      const payload = await readJsonResponse(refreshed, refreshed.url, "AI 설정") as Payload;
      if (!refreshed.ok || !payload.success) throw new Error(payload.message || "모델 목록을 불러오지 못했습니다.");
      setState(payload as State);
      if (result.status !== "OK") throw new Error(result.message || "모델 목록을 새로고침하지 못했습니다. 기존 설정은 유지됩니다.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "모델 목록을 새로고침하지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }
  const available = state?.modelOptions ?? [];
  function modelInfo(id: string | null, purpose: "ORDER" | "TRANSLATION") {
    if (!id) return "미선택";
    const model = state?.modelOptions.find(item => item.id === id);
    if (!model) return `${id} · 관리자 등록 필요`;
    const selectable = purpose === "ORDER" ? model.orderSelectable : model.translationSelectable;
    const reasons = purpose === "ORDER" ? model.orderReasons : model.translationReasons;
    const status = selectable ? "사용 가능" : [...new Set(reasons.map(reason => reasonText[reason] ?? "정책 확인 필요"))].join(" · ");
    return `${model.name} (${id}) · ${status}`;
  }
  const costRows = [["주문 도우미", "orderDailyWon", "orderMonthlyWon"], ["통역", "translationDailyWon", "translationMonthlyWon"], ["전체", "totalDailyWon", "totalMonthlyWon"]] as const;
  const display = (field: Field, value: AiSettings[AiSettingKey]) => field.kind === "toggle" ? (value ? "ON" : "OFF")
    : value === null ? (field.kind === "model" ? "미선택" : "미설정") : `${value}${field.kind === "cost" ? "원" : field.unit ?? ""}`;
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
    <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-extrabold">AI 기본 설정</h2><button className="min-h-11 rounded-lg border border-slate-300 px-4 font-bold disabled:opacity-50" disabled={!state || busy} onClick={() => { if (state) { setDraft({ ...state.settings }); setAdminDraft({ descriptionEnabled: state.adminSettings.descriptionEnabled, translationEnabled: state.adminSettings.translationEnabled, descriptionModel:state.adminSettings.descriptionModel, translationModel:state.adminSettings.translationModel }); setOpen(true); setError(""); setConflict(false); } }} type="button">수정</button></div>
    <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">현재 관리자와 고객 AI의 실제 실행은 차단되어 있습니다. 아래 ON/OFF는 설정 상태입니다.</p>
    <p className="mt-2 text-sm"><a className="text-blue-700 underline" href="/tdkadm/security/api">OpenAI API 키 관리</a></p>
    {state?.adminSettings && <section className="mt-3 rounded-xl border border-slate-200 p-3 text-sm"><h3 className="font-bold">관리자 AI</h3><p className="mt-1">설명 생성: {state.adminSettings.enabled && state.adminSettings.descriptionEnabled ? "ON" : "OFF"} · 모델: {state.adminSettings.descriptionModel ?? "미선택"}</p><p>자동 번역: {state.adminSettings.enabled && state.adminSettings.translationEnabled ? "ON" : "OFF"} · 모델: {state.adminSettings.translationModel ?? "미선택"}</p></section>}
    {state && <p className="mt-2 text-sm text-slate-600">OpenAI API 사용 준비: {state.apiReady ? "키 사용 허용" : "사용 불가"} · 비용 한도 미설정은 무제한이 아닙니다.</p>}
    {state && <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">{groups.map(group => <section className="min-w-0 rounded-xl border border-slate-200 p-3" key={group.title}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="mb-2 font-bold text-slate-800">{group.title}</h3>{group.title === "AI 모델 설정" && <button className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50" disabled={busy || open || !state.modelCatalog.configured} onClick={() => void refreshModels()} type="button">모델 목록 새로고침</button>}</div>{group.title === "AI 비용 제한 설정" ? <table className="w-full table-fixed text-sm"><thead><tr className="text-left text-slate-500"><th>구분</th><th>하루</th><th>월간</th></tr></thead><tbody>{costRows.map(([label, daily, monthly]) => <tr key={label}><th className="py-2 text-left font-medium">{label}</th><td>{state.settings[daily] === null ? "미설정" : `${state.settings[daily]}원`}</td><td>{state.settings[monthly] === null ? "미설정" : `${state.settings[monthly]}원`}</td></tr>)}</tbody></table> : <dl>{group.fields.map(field => {
      const purpose = field.key === "orderModel" ? "ORDER" : "TRANSLATION";
      const model = field.kind === "model" && typeof state.settings[field.key] === "string" ? state.modelOptions.find(item => item.id === state.settings[field.key]) : null;
      return <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-2 py-1.5 text-sm" key={field.key}><dt className="text-slate-500">{field.label}</dt><dd className="min-w-0 break-all text-right font-semibold">{field.kind === "model" ? modelInfo(state.settings[field.key] as string | null, purpose) : display(field, state.settings[field.key])}{model && <span className="block text-xs font-normal text-slate-500">입력 ${model.inputUsd ?? "미확인"} · 캐시 {model.cacheStatus === "UNSUPPORTED" ? "미지원" : `$${model.cachedInputUsd ?? "미확인"}`} · 출력 ${model.outputUsd ?? "미확인"} / 100만 토큰<br />{model.conditions ?? "가격 조건 미확인"} · 확인 {model.verifiedAt ?? "미확인"}{model.source && <> · <a className="text-blue-700 underline" href={model.source} rel="noopener noreferrer" target="_blank">공식 가격</a></>}</span>}</dd></div>;
    })}</dl>}{group.title === "AI 모델 설정" && <p className="mt-2 text-xs text-slate-500">{!state.modelCatalog.configured ? "API 키 미등록" : !state.modelCatalog.catalog ? "모델 목록 미확인" : `목록 확인: ${state.modelCatalog.catalog.checkedAt.replace("T", " ").slice(0, 19)} UTC`} · 고가 모델 차단 · 가격은 확인일 기준 Standard 요금입니다.</p>}</section>)}</div>}
    {state && <p className="mt-3 text-xs text-slate-500">마지막 변경: {state.updatedByName ?? "없음"}{state.updatedAt ? ` · ${new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }).format(new Date(state.updatedAt))}` : ""}</p>}
    <AiCostSummary exchangeRateWon={state?.settings.exchangeRateWon ?? null} />
    {!open && error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {open && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/55 p-3" onClick={close}><section aria-labelledby="ai-settings-title" aria-modal="true" className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={event => event.stopPropagation()} role="dialog">
      <h2 className="border-b border-slate-200 px-5 py-4 text-lg font-extrabold" id="ai-settings-title">AI 기본 설정 수정</h2>
      <div className="min-h-0 overflow-y-auto px-4 py-3"><fieldset className="mb-3 rounded-xl border border-slate-200 p-3"><legend className="font-bold">관리자 AI</legend>{([['descriptionEnabled','AI 설명 생성'],['translationEnabled','외국어 자동 번역']] as const).map(([key,label]) => <label key={key} className="flex min-h-11 items-center justify-between text-sm">{label}<input type="checkbox" checked={adminDraft[key]} onChange={event => setAdminDraft(value => ({ ...value, [key]: event.target.checked }))} /></label>)}{([['descriptionModel','설명 생성 모델'],['translationModel','자동 번역 모델']] as const).map(([key,label]) => <label key={key} className="flex min-h-11 items-center justify-between gap-2 text-sm">{label}<select className="min-h-11 max-w-[60%] rounded-lg border px-2" value={adminDraft[key] ?? ""} onChange={event => setAdminDraft(value => ({...value,[key]:event.target.value || null}))}><option value="">미선택</option>{adminDraft[key] && !available.some(model => model.id === adminDraft[key]) && <option value={adminDraft[key]!}>{adminDraft[key]} · 기존 선택</option>}{available.map(model => <option key={model.id} value={model.id}>{model.name} ({model.id})</option>)}</select></label>)}<p className="text-xs text-slate-500">모델 저장 시 서버가 관리자 모델 사용 조건을 확인합니다.</p></fieldset><div className="grid grid-cols-1 gap-3 lg:grid-cols-2">{groups.map(group => <fieldset className="min-w-0 space-y-2 rounded-xl border border-slate-200 p-3" key={group.title}><legend className="mb-2 font-bold">{group.title}</legend>
        {group.title === "AI 비용 제한 설정" ? <table className="w-full table-fixed text-sm"><thead><tr className="text-left text-slate-500"><th>구분</th><th>하루 (원)</th><th>월간 (원)</th></tr></thead><tbody>{costRows.map(([label, daily, monthly]) => <tr key={label}><th className="text-left font-medium">{label}</th>{[daily, monthly].map(key => <td className="p-1" key={key}><input aria-label={`${label} ${key === daily ? "하루" : "월간"} 비용 제한`} className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 px-1 text-right" inputMode="numeric" min={0} max={1000000000} placeholder="미설정" step="1" type="number" value={draft[key] ?? ""} onChange={event => setDraft(value => ({ ...value, [key]: event.target.value === "" ? null : Number(event.target.value) }))} /></td>)}</tr>)}</tbody></table> : group.fields.map(field => <label className="flex min-h-11 items-center justify-between gap-3 text-sm" key={field.key}><span className="min-w-0 text-slate-700">{field.label}</span>
          {field.kind === "toggle" ? <input checked={Boolean(draft[field.key])} className="size-5 shrink-0" onChange={event => setDraft(value => ({ ...value, [field.key]: event.target.checked }))} type="checkbox" />
            : field.kind === "model" ? <select className="min-h-11 max-w-[60%] rounded-lg border border-slate-300 px-2" onChange={event => setDraft(value => ({ ...value, [field.key]: event.target.value || null }))} value={draft[field.key] as string | null ?? ""}><option value="">미선택</option>
              {draft[field.key] && !available.some(model => model.id === draft[field.key]) && <option disabled value={String(draft[field.key])}>{String(draft[field.key])} · 기존 선택 보존 · 관리자 등록 필요</option>}
              {available.map(model => {
                const selectable = field.key === "orderModel" ? model.orderSelectable : model.translationSelectable;
                const reasons = field.key === "orderModel" ? model.orderReasons : model.translationReasons;
                const status = selectable ? "사용 가능" : [...new Set(reasons.map(reason => reasonText[reason] ?? "정책 확인 필요"))].join(" · ");
                return <option disabled={!selectable && model.id !== draft[field.key]} key={model.id} value={model.id}>{model.name} ({model.id}) · {status}</option>;
              })}</select>
              : <input className="min-h-11 w-32 max-w-[50%] rounded-lg border border-slate-300 px-2 text-right" inputMode="numeric" min={field.kind === "cost" ? 0 : AI_NUMBER_RANGES[field.key as keyof typeof AI_NUMBER_RANGES]?.[0]} max={field.kind === "cost" ? 1000000000 : AI_NUMBER_RANGES[field.key as keyof typeof AI_NUMBER_RANGES]?.[1]} onChange={event => {
                const raw = event.target.value;
                setDraft(value => ({ ...value, [field.key]: raw === "" && ((AI_COST_KEYS as readonly string[]).includes(field.key) || field.key in AI_OPTIONAL_NUMBER_RANGES) ? null : raw === "" ? NaN : Number(raw) }));
              }} placeholder={field.kind === "cost" ? "미설정" : undefined} step="1" type="number" value={draft[field.key] === null || Number.isNaN(draft[field.key]) ? "" : String(draft[field.key])} />}
        </label>)}
        {group.title === "AI 모델 설정" && <p className="text-xs text-slate-500">조회된 승인 모델만 선택할 수 있습니다. 사용 불가 모델은 직접 변경할 때까지 유지됩니다.</p>}
        {group.title === "고객 이용 횟수 설정" && <p className="text-xs text-slate-500">고객별 제한은 저장만 하며 실제 차감은 아직 적용되지 않습니다. 입구·테이블 제한과 별개입니다.</p>}
        {group.title === "AI 비용 제한 설정" && <p className="text-xs text-slate-500">이 원화 설정은 USD 비용 예약 한도와 별개이며 현재 실제 호출에 적용되지 않습니다. 빈 값은 미설정입니다.</p>}
      </fieldset>)}</div>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}{conflict && <button className="mt-2 min-h-11 text-sm text-blue-700 underline" disabled={busy} onClick={() => void reload()} type="button">최신 설정 불러오기 (입력 초기화)</button>}</div>
      <div className="grid grid-cols-2 gap-2 border-t border-slate-200 p-4"><button className="min-h-12 rounded-xl bg-slate-100 font-bold" disabled={busy} onClick={close} type="button">취소</button><button className="min-h-12 rounded-xl bg-blue-700 font-bold text-white disabled:opacity-50" disabled={busy} onClick={() => void save()} type="button">{busy ? "저장 중…" : "저장"}</button></div>
    </section></div>}
  </section>;
}
