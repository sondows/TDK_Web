"use client";
import { useEffect, useRef, useState } from "react";
import { readJsonResponse } from "@/lib/api-response";
import { formatUsageUsd, formatUsageWon, type AiUsagePeriod, type AiUsageSummary } from "@/lib/ai-usage-summary-model";

const count = (value: string) => BigInt(value).toLocaleString("ko-KR");
const labels = { TABLE: "테이블 QR 고객", EXTERNAL: "외부 메뉴 고객", STAFF: "직원", ADMIN: "관리자 테스트", UNKNOWN: "접근 유형 미확인" };
const endpoint = "/api/admin/ai/costs?view=usage";

function PeriodCard({ title, period, rate }: { title: string; period: AiUsagePeriod; rate: number | null }) {
  const incomplete = period.unknownUsage !== "0" || period.unknownPrice !== "0" || period.unknownOrigin !== "0";
  const onlyUnknown = period.calls === "0" ? period.unknownOrigin !== "0" : BigInt(period.unknownUsage) + BigInt(period.unknownPrice) === BigInt(period.calls);
  return <div className="min-w-0 rounded-lg bg-slate-50 p-3">
    <h3 className="font-semibold">{title} <span className="text-xs font-normal text-slate-500">{period.period}</span></h3>
    <p className="mt-2 break-words text-xl font-bold">{count(period.calls)}회</p>
    <p className="mt-1 text-xs text-slate-600">{incomplete ? "확인 가능한 사용량 기반 비용" : "사용량 기반 비용 (USD)"}</p>
    <p className="break-all text-lg font-semibold">{onlyUnknown ? "미확인" : formatUsageUsd(period.costNumerator)}</p>
    <p className="break-words text-sm text-slate-600">{onlyUnknown ? "원화 환산 미확인" : rate === null ? "환율 미설정" : `약 ${formatUsageWon(period.costNumerator, rate)}`}</p>
    {incomplete && <p className="mt-2 text-xs font-semibold text-amber-800">미확인 이력이 있어 전체 비용은 미확정입니다.</p>}
    <details className="mt-3 border-t border-slate-200 pt-2 text-sm">
      <summary className="cursor-pointer font-medium">상세 사용량</summary>
      <dl className="mt-2 space-y-1 text-xs">{Object.entries(labels).filter(([key]) => key !== "UNKNOWN" || period.access.UNKNOWN !== "0").map(([key, label]) => <div className="flex flex-wrap justify-between gap-1" key={key}><dt>{label}</dt><dd>{count(period.access[key as keyof typeof labels])}회</dd></div>)}
        <div className="flex flex-wrap justify-between gap-1"><dt>입력 토큰</dt><dd>{count(period.inputTokens)}</dd></div>
        <div className="flex flex-wrap justify-between gap-1"><dt>캐시 입력 토큰</dt><dd>{count(period.cachedInputTokens)}</dd></div>
        <div className="flex flex-wrap justify-between gap-1"><dt>출력 토큰</dt><dd>{count(period.outputTokens)}</dd></div>
        <div className="flex flex-wrap justify-between gap-1"><dt>추론 토큰 (제공된 건)</dt><dd>{period.reasoningReportedCalls === "0" && period.calls !== "0" ? "미제공" : count(period.reasoningTokens)}</dd></div>
        <div className="flex flex-wrap justify-between gap-1"><dt>사용량 미확인</dt><dd>{count(period.unknownUsage)}회</dd></div>
        <div className="flex flex-wrap justify-between gap-1"><dt>가격 계산 불가</dt><dd>{count(period.unknownPrice)}회</dd></div>
        <div className="flex flex-wrap justify-between gap-1"><dt>호출 출처 미확인 (제외)</dt><dd>{count(period.unknownOrigin)}회</dd></div>
      </dl>
    </details>
  </div>;
}

export default function AiCostSummary({ exchangeRateWon }: { exchangeRateWon: number | null }) {
  const [data, setData] = useState<AiUsageSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const lock = useRef(false);
  async function read(signal?: AbortSignal) {
    const response = await fetch(endpoint, { cache: "no-store", signal });
    const value = await readJsonResponse(response, response.url, "AI 사용량") as AiUsageSummary & { success?: boolean };
    if (!response.ok || !value.success || !value.today || !value.month) throw new Error("USAGE_UNAVAILABLE");
    return value;
  }
  useEffect(() => {
    const controller = new AbortController();
    void read(controller.signal).then(value => { if (!controller.signal.aborted) setData(value); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  async function refresh() {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { setData(await read()); setError(false); }
    catch { setError(true); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="min-w-0 rounded-xl border border-slate-200 p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">AI 사용량 및 비용</h2>
      <button type="button" disabled={busy || (!data && !error)} onClick={() => void refresh()} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50">{busy ? "조회 중…" : "사용량 새로고침"}</button></div>
    <p className="mt-1 text-xs text-slate-600">서울 시간 기준 · 실제 호출 시도 횟수 및 호출 당시 승인 가격</p>
    {error && <p role="alert" className="mt-2 text-sm text-red-700">사용량 조회에 실패했습니다.{data && " 마지막 정상 조회 결과를 표시합니다."}</p>}
    {data ? <>
      <div className="mt-3 grid gap-2 sm:grid-cols-2"><PeriodCard title="오늘" period={data.today} rate={exchangeRateWon}/><PeriodCard title="이번 달" period={data.month} rate={exchangeRateWon}/></div>
      <p className="mt-2 text-xs text-slate-500">마지막 정상 조회 {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }).format(new Date(data.checkedAt))}</p>
      {data.legacyUnverified !== "0" && <p className="mt-1 text-xs text-amber-800">이전 예약 이력 중 실제 호출 출처가 확인되지 않은 {count(data.legacyUnverified)}건(전체 기간)은 집계에서 제외됩니다.</p>}
    </> : !error && <p role="status" className="mt-3 text-sm">사용량을 불러오는 중입니다.</p>}
    <p className="mt-2 text-xs text-slate-600">{exchangeRateWon === null ? "원화 참고 환율을 기본 설정에서 저장해 주세요." : `적용 환율 1 USD = ${exchangeRateWon.toLocaleString("ko-KR")}원.`} 원화 환산은 참고 금액이며 OpenAI 실제 청구액과 다를 수 있습니다.</p>
  </section>;
}
