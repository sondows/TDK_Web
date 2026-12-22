"use client";
import { useEffect, useRef, useState } from "react";
import { readJsonResponse } from "@/lib/api-response";
import { API_CREDENTIAL_MESSAGES, EMPTY_OPENAI_INFO, type OpenAiInfoField, type OpenAiManagementInfo } from "@/lib/openai-management-model";

type State = { configured: boolean; maskedKey: string | null; enabled: boolean; masterKeyConfigured: boolean;
  updatedAt: string | null; updatedByStaffId: number | null; updatedByName: string | null; revision: number; info: OpenAiManagementInfo;
  credentialError: "MASTER_KEY_ERROR" | "DECRYPTION_ERROR" | null;
  connection: { status: string; checkedAt: string; durationMs: number; staffId: number; staffName: string | null } | null };
type Payload = Partial<State> & { success?: boolean; message?: string };
const endpoint = "/api/admin/security/openai";
const connectionLabels: Record<string, string> = { OK: "연결 정상", AUTH_FAILED: "인증 실패", FORBIDDEN: "접근 권한 부족", RATE_LIMIT: "요청 한도 초과", QUOTA_EXCEEDED: "사용량·지출 한도 초과", NETWORK_ERROR: "연결 실패", TIMEOUT: "응답 시간 초과", SERVER_ERROR: "OpenAI 서버 오류", INVALID_RESPONSE: "응답 형식 오류", MODEL_UNAVAILABLE: "모델 접근 불가", CANCELLED: "요청 취소", UNKNOWN: "기타 오류" };
const groups: Array<{ title: string; fields: Array<[OpenAiInfoField, string]> }> = [
  { title: "계정 정보", fields: [["loginMethod", "로그인 방식"], ["loginId", "로그인 ID"], ["organization", "조직 이름"], ["project", "프로젝트 이름"]] },
  { title: "API 정보", fields: [["keyName", "API 키 이름"]] },
];
const links = [["OpenAI 관리", "https://platform.openai.com/"], ["결제 관리", "https://platform.openai.com/settings/organization/billing/overview"],
  ["사용량 확인", "https://platform.openai.com/usage"], ["API 키 관리", "https://platform.openai.com/api-keys"]] as const;

// OpenAI icon from Simple Icons (CC0-1.0); rendered locally without an external request.
function Logo() {
  return <svg aria-hidden="true" className="size-7 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" /></svg>;
}

export default function OpenAiApiManagement() {
  const [state, setState] = useState<State | null>(null);
  const [info, setInfo] = useState<OpenAiManagementInfo>({ ...EMPTY_OPENAI_INFO });
  const [key, setKey] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(false);
  const lock = useRef(false);
  const storageError = state && (state.credentialError ?? (!state.masterKeyConfigured ? "MASTER_KEY_ERROR" : null));

  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(async response => {
      const payload = await readJsonResponse(response, response.url, "API request") as Payload;
      if (!response.ok || !payload.success) throw new Error(payload.message || "OpenAI API 설정을 불러오지 못했습니다.");
      if (!controller.signal.aborted) setState(payload as State);
    }).catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "API 설정을 불러오지 못했습니다."); });
    return () => controller.abort();
  }, []);

  function close() { if (lock.current) return; setKey(""); setEditing(false); setError(""); }
  async function submit(action: "save" | "delete") {
    if (!state || lock.current) return;
    if (action === "delete" && !window.confirm("OpenAI API 키를 삭제하고 사용을 중지하시겠습니까?")) return;
    lock.current = true; setBusy(true); setError(""); setMessage(""); setConflict(false);
    try {
      const response = await fetch(endpoint, { method: action === "save" ? "PUT" : "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "save" ? { apiKey: key, enabled, info, revision: state.revision } : { revision: state.revision }) });
      const payload = await readJsonResponse(response, response.url, "API request") as Payload;
      if (!response.ok || !payload.success) { setConflict(response.status === 409); throw new Error(payload.message || "API 설정을 저장하지 못했습니다."); }
      setState(payload as State); setKey("");
      if (action === "save") { setEditing(false); setMessage("OpenAI 관리 정보를 저장했습니다."); }
      else { setEnabled(false); setMessage("API 키를 삭제했습니다. 다른 수정 사항은 저장되지 않았습니다."); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "API 설정을 저장하지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function reloadAfterConflict() {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const payload = await readJsonResponse(response, response.url, "API request") as Payload;
      if (!response.ok || !payload.success) throw new Error(payload.message || "API 설정을 불러오지 못했습니다.");
      const latest = payload as State;
      setState(latest); setInfo({ ...latest.info }); setEnabled(latest.enabled); setKey(""); setConflict(false); setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "API 설정을 불러오지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function testConnection() {
    if (!state?.configured || lock.current) return;
    lock.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(`${endpoint}/test`, { method: "POST" });
      const payload = await readJsonResponse(response, response.url, "연결 테스트") as Payload;
      if (!response.ok || !payload.success) throw new Error(payload.message || "연결 테스트를 완료하지 못했습니다.");
      const refresh = await fetch(endpoint, { cache: "no-store" });
      const latest = await readJsonResponse(refresh, refresh.url, "API 상태") as Payload;
      if (!refresh.ok || !latest.success) throw new Error(latest.message || "연결 결과를 불러오지 못했습니다.");
      setState(latest as State);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "연결 테스트를 완료하지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }
  const row = (label: string, value: string | null | undefined, color = "text-slate-900") => <div className="flex min-w-0 justify-between gap-4 py-1.5 text-sm" key={label}><dt className="shrink-0 text-slate-500">{label}</dt><dd className={`min-w-0 break-all text-right font-semibold ${color}`}>{value || "—"}</dd></div>;
  return <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
    <div className="flex items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900"><Logo />OpenAI API</h2>
      <button className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-700 disabled:opacity-50" disabled={!state || busy} onClick={() => {
        if (!state) return; setInfo({ ...state.info }); setEnabled(state.enabled); setKey(""); setError(""); setMessage(""); setConflict(false); setEditing(true);
      }} type="button">수정</button></div>
    <p className="mt-2 text-xs leading-5 text-slate-500">관리자가 입력한 참고 정보이며 OpenAI 계정과 자동으로 동기화되지 않습니다.</p>
    {state && <dl className="mt-3">{groups.map(group => <div className="border-t border-slate-200 py-3" key={group.title}>
      <dt className="mb-1 text-xs font-bold text-slate-600">{group.title}</dt><dd><dl>{group.fields.map(([field, label]) => row(label, state.info[field]))}
        {group.title === "API 정보" && <>{row("API 키 등록 상태", state.configured ? `등록됨 · ${state.maskedKey ?? "••••••••"}` : "미등록")}{row("API 사용 허용", state.enabled ? "ON" : "OFF")}{row("마지막 변경 직원", state.updatedByName ? `${state.updatedByName} (ID ${state.updatedByStaffId})` : null)}{row("마지막 변경 일시", state.updatedAt ? new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }).format(new Date(state.updatedAt)) : null)}</>}
      </dl></dd></div>)}</dl>}
    {state && <section className="border-t border-slate-200 py-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold text-slate-800">연결 정보</h3><button className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50" disabled={!state.configured || Boolean(storageError) || busy || editing} onClick={() => void testConnection()} type="button">{busy ? "처리 중…" : "연결 테스트"}</button></div>
      <dl className="mt-1">{row("연결 상태", !state.configured ? "미등록" : state.credentialError ? "서버 설정 오류" : state.connection ? (connectionLabels[state.connection.status] ?? "기타 오류") : "미확인", state.credentialError ? "text-red-700" : !state.connection ? "text-slate-500" : state.connection.status === "OK" ? "text-emerald-700" : "text-red-700")}{row("응답 시간", state.connection ? `${state.connection.durationMs}ms` : null)}{row("마지막 테스트", state.connection ? new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }).format(new Date(state.connection.checkedAt)) : null)}{row("테스트 실행 관리자", state.connection ? `${state.connection.staffName ?? "관리자"} (ID ${state.connection.staffId})` : null)}</dl>
      <p className="mt-2 text-xs text-slate-500">모델 목록 조회를 확인합니다. 답변 생성이나 결제 잔액 확인은 수행하지 않습니다.</p></section>}
    <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-200 pt-3">{links.map(([label, href]) => <a className="text-sm font-semibold text-blue-700 underline underline-offset-2" href={href} key={href} rel="noopener noreferrer" target="_blank">{label} ↗</a>)}</div>
    {!editing && (error || storageError) && <p className="mt-3 text-sm text-red-700" role="alert">{error || (storageError && API_CREDENTIAL_MESSAGES[storageError])}</p>}
    {!editing && message && <p className="mt-3 text-sm text-emerald-800" role="status">{message}</p>}
    {editing && state && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/55 p-3" onClick={close}>
      <section aria-labelledby="openai-edit-title" aria-modal="true" className="flex max-h-[min(90dvh,48rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={event => event.stopPropagation()} role="dialog">
        <h2 className="shrink-0 border-b border-slate-200 px-5 py-4 text-lg font-extrabold" id="openai-edit-title">OpenAI 관리 정보 수정</h2>
        <div className="min-h-0 overflow-y-auto px-5 py-4">{groups.map(group => <fieldset className="mb-4 space-y-3" key={group.title}><legend className="mb-2 text-sm font-bold text-slate-800">{group.title}</legend>
          {group.fields.map(([field, label]) => <label className="block text-sm font-semibold text-slate-700" key={field}>{label}
            {field === "loginMethod" ? <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal" onChange={event => setInfo(value => ({ ...value, [field]: event.target.value }))} value={info[field]}><option value="">선택 안 함</option>{["Google", "이메일", "Microsoft", "Apple", "기타"].map(item => <option key={item}>{item}</option>)}</select>
              : <input autoComplete="off" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 font-normal" maxLength={100} onChange={event => setInfo(value => ({ ...value, [field]: event.target.value }))} value={info[field]} />}</label>)}
        </fieldset>)}
          <label className="block text-sm font-semibold text-slate-700">새로운 API 키<input autoComplete="new-password" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 font-normal" disabled={Boolean(storageError)} maxLength={512} onChange={event => setKey(event.target.value)} type="password" value={key} /></label>
          <p className="mt-1 text-xs text-slate-500">새로운 API 키를 입력하지 않으면 기존 API 키가 유지됩니다.</p>
          <label className="mt-3 flex min-h-11 items-center gap-2 text-sm font-semibold"><input checked={enabled} disabled={busy || Boolean(storageError) || (!state.configured && !key)} onChange={event => setEnabled(event.target.checked)} type="checkbox" /> API 사용 허용</label>
          {state.configured && <button className="min-h-10 text-sm font-semibold text-red-700 underline" disabled={busy || Boolean(storageError)} onClick={() => void submit("delete")} type="button">기존 API 키 삭제</button>}
          {storageError && <p className="mt-2 text-sm text-amber-800" role="alert">{API_CREDENTIAL_MESSAGES[storageError]}</p>}
          <p className="mt-2 text-xs text-slate-500">비밀번호, 전체 카드번호, CVC, PIN, 유효기간과 로그인 토큰은 입력하지 마세요.</p>
          {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}{conflict && <button className="mt-2 min-h-11 text-sm font-semibold text-blue-700 underline" disabled={busy} onClick={() => void reloadAfterConflict()} type="button">최신 정보 불러오기 (입력 내용 초기화)</button>}{message && <p className="mt-3 text-sm text-emerald-800" role="status">{message}</p>}
        </div><div className="grid shrink-0 grid-cols-2 gap-2 border-t border-slate-200 p-4"><button className="min-h-12 rounded-xl bg-slate-100 font-bold text-slate-700 disabled:opacity-50" disabled={busy} onClick={close} type="button">취소</button><button className="min-h-12 rounded-xl bg-blue-700 font-bold text-white disabled:opacity-50" disabled={busy || Boolean(storageError && state.configured)} onClick={() => void submit("save")} type="button">{busy ? "저장 중…" : "저장"}</button></div>
      </section></div>}
  </section>;
}
