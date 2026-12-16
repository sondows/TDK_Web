"use client";
import { useEffect, useState } from "react";
import AiCostsCredential from "./AiCostsCredential";

type Area = { area: string; budget: string | null; spent: string | null; reserved: string | null; calls: number | null; revision: number | null };
type Result = { period: string; areas: Area[]; openAi:{status:string;amount:string|null;checkedAt:string|null} };
function usd(nano: string | null) {
  if (nano === null) return "미설정";
  const n = BigInt(nano), whole = n / BigInt(1000000000), fraction = (n % BigInt(1000000000)).toString().padStart(9, "0").replace(/0+$/, "");
  return `$${whole.toLocaleString("en-US")}${fraction ? `.${fraction}` : ""}`;
}
function percent(spent: string | null, budget: string | null) {
  if (spent === null || budget === null || BigInt(budget) === BigInt(0)) return "—";
  const tenths = BigInt(spent) * BigInt(1000) / BigInt(budget);
  return `${tenths / BigInt(10)}.${tenths % BigInt(10)}%`;
}
export default function AiCostSummary({ exchangeRateWon }: { exchangeRateWon: number | null }) {
  const [data, setData] = useState<Result | null>(null), [error, setError] = useState(false);
  const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), [draft, setDraft] = useState<Record<string,string>>({}), [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/admin/ai/costs", { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const value = await response.json(); if (!value.success || !Array.isArray(value.areas)) throw new Error();
      if (!controller.signal.aborted) setData(value);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  const labels: Record<string,string> = { GLOBAL: "전체", ADMIN: "관리자", CUSTOMER: "고객" };
  async function reloadCosts() { try { const response=await fetch("/api/admin/ai/costs",{cache:"no-store"}); const value=await response.json(); if (!response.ok || !value.success) throw new Error(); setData(value); setError(false); } catch { setError(true); } }
  async function refreshOpenAi() { if (busy) return; setBusy(true); setMessage("");
    try { const response=await fetch("/api/admin/ai/costs",{method:"POST"}); const value=await response.json();
      if (!response.ok || !value.success) throw new Error(value.message || "비용 조회에 실패했습니다.");
      setData(current=>current ? {...current,openAi:value.openAi} : current);
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "비용 조회에 실패했습니다."); await reloadCosts(); } finally { setBusy(false); }
  }
  const money = (value: string | null) => value === null || exchangeRateWon === null ? usd(value) : `${usd(value)} (약 ${((BigInt(value) * BigInt(exchangeRateWon) + BigInt(500000000)) / BigInt(1000000000)).toLocaleString("ko-KR")}원)`;
  async function save() {
    if (!data || busy) return;
    try {
      const changes = data.areas.map(row => {
        const raw = (draft[row.area] ?? "").trim();
        if (raw === "") return { area: row.area, budget: null, revision: row.revision };
        if (!/^(0|[1-9]\d{0,20})(?:\.\d{1,9})?$/.test(raw)) throw new Error("USD 금액을 소수점 이하 9자리까지 입력해 주세요.");
        const [whole, fraction = ""] = raw.split(".");
        return { area: row.area, budget: (BigInt(whole) * BigInt(1000000000) + BigInt(fraction.padEnd(9,"0"))).toString(), revision: row.revision };
      });
      setBusy(true); setMessage("");
      const response = await fetch("/api/admin/ai/costs", { method:"PUT", headers:{ "Content-Type":"application/json" }, body:JSON.stringify({ period:data.period, changes }) });
      const body = await response.json(); if (!response.ok || !body.success) throw new Error(body.message || "저장하지 못했습니다.");
      setData(body); setEditing(false);
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return <section className="mt-4 rounded-xl border border-slate-200 p-3"><h3 className="font-bold">이번 달 사용 현황</h3>
    {error ? <p className="mt-2 text-sm text-red-700">사용 현황을 불러오지 못했습니다.</p> : !data ? <p className="mt-2 text-sm">불러오는 중…</p> : <>
      <p className="mt-1 text-xs text-slate-500">{data.period} 서울 시간 기준 · 발송 시도 횟수는 결과 미확정 건을 포함합니다.</p>
      <div className="mt-2 space-y-2">{data.areas.map(row => <div key={row.area} className="rounded-lg bg-slate-50 p-2 text-sm"><strong>{labels[row.area]}</strong> · 정산 {money(row.spent)} · 예약/미확정 {money(row.reserved)} · 한도 {money(row.budget)} · 사용률 {percent(row.spent,row.budget)}{row.calls !== null && ` · 발송 시도 ${row.calls}회`}</div>)}</div>
      <p className="mt-2 text-xs text-slate-500">정산액과 예약액은 별도입니다. 예약에 적용되는 USD 한도이며 기존 화면의 원화 한도와 별개입니다. 이번 달 예산이 없으면 미설정으로 표시합니다.</p>
      {!editing ? <button type="button" className="mt-2 rounded border px-3 py-2 text-sm" onClick={() => { setDraft(Object.fromEntries(data.areas.map(row => [row.area, row.budget === null ? "" : usd(row.budget).slice(1).replaceAll(",", "")]))); setMessage(""); setEditing(true); }}>월간 예산 수정</button> : <div className="mt-2 space-y-2">{data.areas.map(row => <label className="flex items-center justify-between gap-2 text-sm" key={row.area}>{labels[row.area]} 월간 한도 (USD)<input className="w-40 rounded border p-2 text-right" inputMode="decimal" value={draft[row.area] ?? ""} placeholder="미설정" onChange={event => setDraft(value => ({ ...value, [row.area]: event.target.value }))} /></label>)}<p className="text-xs text-slate-500">정산액과 예약액의 합보다 낮게 설정할 수 없습니다. 새 예산의 요청당 상한은 기존 정책대로 별도 설정이 필요합니다.</p><button disabled={busy} className="mr-2 rounded bg-blue-700 px-3 py-2 text-sm text-white" type="button" onClick={() => void save()}>저장</button><button disabled={busy} type="button" onClick={() => setEditing(false)}>취소</button></div>}
      {message && editing && <p role="alert" className="mt-2 text-sm text-red-700">{message}</p>}
    </>}
    <p className="mt-2 text-sm">OpenAI 프로젝트 비용: {data?.openAi?.amount == null ? (data?.openAi?.status === "UNCONFIGURED" ? "키 미설정" : "조회 전") : money(data.openAi.amount)} · 마지막 정상 조회: {data?.openAi?.checkedAt ? new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"medium",timeStyle:"short"}).format(new Date(data.openAi.checkedAt)) : "없음"}{data?.openAi?.status === "FAILED" ? " · 최근 조회 실패" : data?.openAi?.status === "PENDING" ? " · 조회 중" : ""}</p>
    <p className="mt-1 text-xs text-slate-500">차이: 비교 불가 · 기존 내부 비용의 프로젝트 귀속을 확인할 수 없습니다.</p>
    <button type="button" disabled={busy} onClick={()=>void refreshOpenAi()} className="mt-2 rounded border px-3 py-2 text-sm disabled:opacity-50">OpenAI 비용 조회</button>
    {message && !editing && <p role="alert" className="mt-2 text-sm text-red-700">{message}</p>}
    <AiCostsCredential onChanged={()=>void reloadCosts()} />
    <p className="mt-1 text-xs text-slate-500">관리자 API 키와 동일 프로젝트의 조회 연결이 필요합니다. {exchangeRateWon === null ? "환율이 설정되지 않아 원화 환산은 표시하지 않습니다." : `표시 환율: 1 USD = ${exchangeRateWon.toLocaleString("ko-KR")}원. USD 예산과 정산액은 변경되지 않습니다.`}</p>
  </section>;
}
