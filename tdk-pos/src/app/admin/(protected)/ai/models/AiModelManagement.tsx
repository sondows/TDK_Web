"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { readJsonResponse } from "@/lib/api-response";
import { compareExactModelUsd, compareModelPrices, parseModelUsd, type ModelPrice } from "@/lib/ai-model-policy";

type Price = ModelPrice & {
  priceVersion: number; approvalStatus: "DRAFT" | "APPROVED" | "RETIRED"; currency: string; unitTokens: number;
  boundedRatesVerified: number; effectiveFrom: string; effectiveUntil: string | null; approvedByStaffId: number | null;
  approvedAt: string | null; createdAt: string;
};
type ManagedModel = {
  modelId: string; displayName: string; notes: string | null; textVerified: number; textSource: string | null;
  textVerifiedAt: string | null; shutdownAt: string | null; enabled: number; orderEnabled: number; translationEnabled: number;
  currentPriceVersion: number | null; priceReviewRequired: number; revision: number; accessStatus: string;
  orderPolicyEligible: boolean; translationPolicyEligible: boolean; callable: boolean; prices: Price[];
  orderPolicyReasons:string[]; manualConfirmation:{staffId:number;confirmedAt:string;verifiedAt:string;sourceUrl:string;conditions:string}|null;
  priceReviewVerified: boolean; priceReviews: { reviewId:number; revision:number; status:string; reasonCode:string; checkedAt:string; confirmedAt:string|null; confirmedByStaffId:number|null }[];
};
type SafetyPolicy = { maxInputUsd: string | null; maxCachedInputUsd: string | null; maxOutputUsd: string | null; revision: number;
  updatedAt: string | null; updatedByStaffId: number | null; updatedByName: string | null };
type Payload = { success?: boolean; message?: string; changed?: boolean; priceVersion?: number; models?: ManagedModel[]; safetyPolicyConfigured?: boolean;
  safetyPolicy?: SafetyPolicy; discoveredModelIds?: string[] };
type ModelDraft = { modelId: string; displayName: string; notes: string; textVerified: boolean; textSource: string; textVerifiedAt: string;
  shutdownAt: string; enabled: boolean; orderEnabled: boolean; translationEnabled: boolean };
type PriceDraft = { inputUsd: string; cachedInputUsd: string; cacheStatus: "PRICED" | "UNSUPPORTED"; outputUsd: string;
  verifiedAt: string; sourceUrl: string; serviceTier: "default"; conditions: string; boundedRatesVerified: boolean };
type Dialog = { kind: "model"; model: ManagedModel | null } | { kind: "price"; model: ManagedModel } |
  { kind: "history"; model: ManagedModel };
const endpoint = "/api/admin/ai/models";
const officialPricing = "https://developers.openai.com/api/docs/pricing";
const today = () => new Date().toISOString().slice(0, 10);
const emptyModel = (): ModelDraft => ({ modelId: "", displayName: "", notes: "", textVerified: false, textSource: "", textVerifiedAt: "",
  shutdownAt: "", enabled: false, orderEnabled: false, translationEnabled: false });
const emptyPrice = (): PriceDraft => ({ inputUsd: "", cachedInputUsd: "", cacheStatus: "PRICED", outputUsd: "", verifiedAt: today(),
  sourceUrl: officialPricing, serviceTier: "default", conditions: "", boundedRatesVerified: false });
const dateValue = (value: string | null) => value ? value.slice(0, 10) : "";
const decimal = (value: string | null | undefined) => {
  if (value == null) return "미확인";
  const [whole, fraction] = value.split(".");
  return `$${whole}.${(fraction ?? "").replace(/0+$/, "") || "0"}`;
};
const currentPrice = (model: ManagedModel) => model.prices.find(price => price.priceVersion === model.currentPriceVersion) ?? null;
const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—";

function policyReason(model: ManagedModel, configured: boolean) {
  if (model.callable) return "호출 가능";
  if (model.priceReviewRequired || !model.priceReviewVerified) return "가격 및 과금 조건 검토 미완료: 신규 호출 차단";
  if (!configured) return "안전 단가 상한 미설정";
  if (model.accessStatus !== "AVAILABLE") return "현재 API 접근 미확인";
  if (!model.textVerified) return "텍스트 생성 지원 미확인";
  if (!currentPrice(model)) return "현재 승인 가격 없음";
  if (!model.enabled) return "모델 전체 사용 승인 OFF";
  return "기능별 승인 또는 추가 정책 조건 미충족";
}

export default function AiModelManagement() {
  const [models, setModels] = useState<ManagedModel[]>([]);
  const [safetyConfigured, setSafetyConfigured] = useState(false);
  const [safetyPolicy, setSafetyPolicy] = useState<SafetyPolicy>({ maxInputUsd:null, maxCachedInputUsd:null, maxOutputUsd:null,
    revision:0, updatedAt:null, updatedByStaffId:null, updatedByName:null });
  const [capDraft, setCapDraft] = useState({ maxInputUsd:"", maxCachedInputUsd:"", maxOutputUsd:"" });
  const [capDialog, setCapDialog] = useState(false);
  const [discoveredModelIds, setDiscoveredModelIds] = useState<string[]>([]);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [keyConfigured, setKeyConfigured] = useState<boolean | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [modelDraft, setModelDraft] = useState<ModelDraft>(emptyModel());
  const [priceDraft, setPriceDraft] = useState<PriceDraft>(emptyPrice());
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("name");
  const [approvedOnly, setApprovedOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const lock = useRef(false);

  const load = useCallback(async () => {
    const response = await fetch(endpoint, { cache: "no-store" });
    const payload = await readJsonResponse(response, response.url, "모델 관리") as Payload;
    if (!response.ok || !payload.success) throw new Error(payload.message || "모델 목록을 불러오지 못했습니다.");
    setModels(payload.models ?? []);
    setSafetyConfigured(Boolean(payload.safetyPolicyConfigured));
    setSafetyPolicy(payload.safetyPolicy ?? { maxInputUsd:null, maxCachedInputUsd:null, maxOutputUsd:null, revision:0, updatedAt:null, updatedByStaffId:null, updatedByName:null });
    setDiscoveredModelIds(payload.discoveredModelIds ?? []);
  }, []);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        const payload = await readJsonResponse(response, response.url, "모델 관리") as Payload;
        if (!response.ok || !payload.success) throw new Error(payload.message || "모델 목록을 불러오지 못했습니다.");
        if (active) { setModels(payload.models ?? []); setSafetyConfigured(Boolean(payload.safetyPolicyConfigured));
          setSafetyPolicy(payload.safetyPolicy ?? { maxInputUsd:null, maxCachedInputUsd:null, maxOutputUsd:null, revision:0, updatedAt:null, updatedByStaffId:null, updatedByName:null });
          setDiscoveredModelIds(payload.discoveredModelIds ?? []); }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "모델 목록을 불러오지 못했습니다.");
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; controller.abort(); };
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const rows = models.filter(model => (!query || `${model.displayName} ${model.modelId}`.toLocaleLowerCase().includes(query))
      && (!approvedOnly || Boolean(model.enabled)));
    return rows.sort((a, b) => {
      const ap = currentPrice(a), bp = currentPrice(b);
      if (sort === "input" || sort === "output") {
        const av = parseModelUsd(sort === "input" ? ap?.inputUsd : ap?.outputUsd);
        const bv = parseModelUsd(sort === "input" ? bp?.inputUsd : bp?.outputUsd);
        if (av === null) return bv === null ? a.displayName.localeCompare(b.displayName) : 1;
        if (bv === null) return -1;
        return av < bv ? -1 : av > bv ? 1 : a.displayName.localeCompare(b.displayName);
      }
      return a.displayName.localeCompare(b.displayName);
    });
  }, [models, search, sort, approvedOnly]);

  const registeredIds = new Set(models.map(model => model.modelId));
  const searchedDiscoveries = discoveredModelIds.filter(modelId => {
    const name = models.find(model => model.modelId === modelId)?.displayName ?? "";
    return `${name} ${modelId}`.toLocaleLowerCase().includes(catalogSearch.trim().toLocaleLowerCase());
  });

  async function reload() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try { await load(); setConflict(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "모델 목록을 불러오지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }
  function openModel(model: ManagedModel | null) {
    setError(""); setConflict(false); setNotice("");
    setModelDraft(model ? { modelId: model.modelId, displayName: model.displayName, notes: model.notes ?? "", textVerified: Boolean(model.textVerified),
      textSource: model.textSource ?? "", textVerifiedAt: dateValue(model.textVerifiedAt), shutdownAt: dateValue(model.shutdownAt), enabled: Boolean(model.enabled),
      orderEnabled: Boolean(model.orderEnabled), translationEnabled: Boolean(model.translationEnabled) } : emptyModel());
    setDialog({ kind: "model", model });
    if (!model) {
      setCatalogSearch(""); setKeyConfigured(null);
      void fetch("/api/admin/security/openai", { cache: "no-store" }).then(async response => {
        const payload = await readJsonResponse(response, response.url, "API 설정") as { configured?: boolean };
        if (!response.ok) throw new Error();
        setKeyConfigured(Boolean(payload.configured));
      }).catch(() => setKeyConfigured(null));
    }
  }
  function openPrice(model: ManagedModel) {
    const price = currentPrice(model);
    setError(""); setConflict(false); setNotice("");
    setPriceDraft(price ? { inputUsd: price.inputUsd ?? "", cachedInputUsd: price.cachedInputUsd ?? "", cacheStatus: price.cacheStatus === "UNSUPPORTED" ? "UNSUPPORTED" : "PRICED",
      outputUsd: price.outputUsd ?? "", verifiedAt: model.manualConfirmation?.verifiedAt ?? dateValue(price.verifiedAt), sourceUrl: model.manualConfirmation?.sourceUrl ?? price.sourceUrl, serviceTier: "default", conditions: model.manualConfirmation?.conditions ?? price.conditions,
      boundedRatesVerified: false } : emptyPrice());
    setDialog({ kind: "price", model });
  }
  async function submitModel(event: FormEvent) {
    event.preventDefault();
    if (lock.current || dialog?.kind !== "model") return;
    lock.current = true; setBusy(true); setError(""); setConflict(false);
    const model = dialog.model;
    const body = model ? { action: "update", modelId: model.modelId, revision: model.revision, displayName: modelDraft.displayName, notes: modelDraft.notes,
      textVerified: modelDraft.textVerified, textSource: modelDraft.textSource, textVerifiedAt: modelDraft.textVerified ? modelDraft.textVerifiedAt : null,
      shutdownAt: modelDraft.shutdownAt ? new Date(`${modelDraft.shutdownAt}T00:00:00Z`).toISOString().replace(/\.000Z$/, "Z") : null,
      enabled: modelDraft.enabled, orderEnabled: modelDraft.orderEnabled, translationEnabled: modelDraft.translationEnabled }
      : { action: "register", modelId: modelDraft.modelId, displayName: modelDraft.displayName, notes: modelDraft.notes };
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await readJsonResponse(response, response.url, "모델 저장") as Payload;
      if (!response.ok || !payload.success) { setConflict(response.status === 409); throw new Error(payload.message || "모델을 저장하지 못했습니다."); }
      await load(); setDialog(null); setNotice("모델 정보를 저장했습니다.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "모델을 저장하지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function submitPrice(event: FormEvent) {
    event.preventDefault();
    if (lock.current || dialog?.kind !== "price") return;
    lock.current = true; setBusy(true); setError(""); setConflict(false);
    const model = dialog.model;
    const body = { action: "approvePrice", modelId: model.modelId, revision: model.revision, currentPriceVersion:model.currentPriceVersion,
      pendingReviews:model.priceReviews.filter(review=>review.status === "PENDING").map(review=>({reviewId:review.reviewId,revision:review.revision})),
      currency:"USD",unitTokens:1000000,contextProfile:"SHORT_272K",surchargeProfile:"NONE_FOR_REQUEST", ...priceDraft,
      cachedInputUsd: priceDraft.cacheStatus === "UNSUPPORTED" ? null : priceDraft.cachedInputUsd,
      effectiveFrom: new Date().toISOString().replace(/\.\d{3}Z$/, "Z") };
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await readJsonResponse(response, response.url, "가격 승인") as Payload;
      if (!response.ok || !payload.success) { setConflict(response.status === 409); throw new Error(payload.message || "가격을 승인하지 못했습니다."); }
      await load(); setDialog(null); setNotice(payload.changed === false ? "현재 승인 가격과 같아 새 버전은 만들지 않았습니다." : `가격 버전 ${payload.priceVersion ?? ""}을 승인했습니다.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "가격을 승인하지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function refreshDiscovery() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/security/openai/test", { method: "POST" });
      const result = await readJsonResponse(response, response.url, "API 모델 목록") as { success?: boolean; status?: string; message?: string };
      if (!response.ok || !result.success || result.status !== "OK") throw new Error(result.message || "API 모델 목록을 확인하지 못했습니다.");
      await load(); setKeyConfigured(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "API 모델 목록을 확인하지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }
  function editSafetyCaps() {
    setCapDraft({ maxInputUsd:safetyPolicy.maxInputUsd ?? "", maxCachedInputUsd:safetyPolicy.maxCachedInputUsd ?? "", maxOutputUsd:safetyPolicy.maxOutputUsd ?? "" });
    setError(""); setConflict(false); setCapDialog(true);
  }
  async function submitSafetyCaps(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setConflict(false);
    try {
      const response = await fetch(endpoint, { method:"POST", headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({ action:"safetyCaps", revision:safetyPolicy.revision,
          maxInputUsd:capDraft.maxInputUsd || null, maxCachedInputUsd:capDraft.maxCachedInputUsd || null, maxOutputUsd:capDraft.maxOutputUsd || null }) });
      const payload = await readJsonResponse(response, response.url, "안전 상한") as Payload;
      if (!response.ok || !payload.success) { setConflict(response.status === 409); throw new Error(payload.message || "안전 상한을 저장하지 못했습니다."); }
      await load(); setCapDialog(false); setNotice("안전 상한을 저장했습니다.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "안전 상한을 저장하지 못했습니다."); }
    finally { lock.current = false; setBusy(false); }
  }
  function close() { if (!lock.current) { setDialog(null); setError(""); setConflict(false); } }
  function closeSafetyCaps() { if (!lock.current) { setCapDialog(false); setError(""); setConflict(false); } }
  const changedPrice = dialog?.kind === "price" ? currentPrice(dialog.model) : null;
  const comparison: ReturnType<typeof compareModelPrices> | null = dialog?.kind === "price" && changedPrice?.inputUsd != null && changedPrice.outputUsd != null && changedPrice.verifiedAt
    ? compareModelPrices({ inputUsd: changedPrice.inputUsd, cachedInputUsd: changedPrice.cachedInputUsd, outputUsd: changedPrice.outputUsd, cacheStatus: changedPrice.cacheStatus,
      serviceTier: changedPrice.serviceTier, conditions: dialog.model.manualConfirmation ? priceDraft.conditions : changedPrice.conditions, sourceUrl: changedPrice.sourceUrl, verifiedAt: dateValue(changedPrice.verifiedAt) },
      { inputUsd: priceDraft.inputUsd, cachedInputUsd: priceDraft.cacheStatus === "UNSUPPORTED" ? null : priceDraft.cachedInputUsd, outputUsd: priceDraft.outputUsd,
        cacheStatus: priceDraft.cacheStatus, serviceTier: priceDraft.serviceTier, conditions: priceDraft.conditions, sourceUrl: priceDraft.sourceUrl, verifiedAt: priceDraft.verifiedAt }) : null;

  return <section className="space-y-4">
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">모델 가격 안전 상한</h2><p className="mt-1 text-xs text-slate-500">USD / 100만 토큰 · 미설정과 0달러는 별도로 저장합니다.</p></div>
        <button className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50" disabled={busy || loading} onClick={editSafetyCaps} type="button">상한 수정</button></div>
      <div className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3"><p>입력 <strong>{decimal(safetyPolicy.maxInputUsd)}</strong></p><p>캐시 입력 <strong>{decimal(safetyPolicy.maxCachedInputUsd)}</strong></p><p>출력 <strong>{decimal(safetyPolicy.maxOutputUsd)}</strong></p></div>
      <p className="mt-2 text-xs text-slate-500">마지막 변경: {safetyPolicy.updatedByName ?? "없음"}{safetyPolicy.updatedAt ? ` · ${dateTime(safetyPolicy.updatedAt)}` : ""}</p>
    </section>
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:flex-wrap sm:items-center">
      <button className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50" disabled={busy} onClick={() => void reload()} type="button">등록 모델 새로고침</button>
      <button className="min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50" disabled={busy} onClick={() => openModel(null)} type="button">모델 등록</button>
      <a className="inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-sm font-semibold text-blue-700 underline" href={officialPricing} rel="noreferrer" target="_blank">공식 가격표 바로가기</a>
    </div>
    <div className="flex flex-col gap-3 sm:flex-row">
      <label className="min-w-0 flex-1 text-sm font-semibold text-slate-700">모델 검색<input className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 font-normal" onChange={event => setSearch(event.target.value)} placeholder="모델명 또는 API 모델 ID" value={search} /></label>
      <label className="text-sm font-semibold text-slate-700">정렬<select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 sm:w-52" onChange={event => setSort(event.target.value)} value={sort}><option value="name">모델명순</option><option value="input">입력 가격 낮은 순</option><option value="output">출력 가격 낮은 순</option></select></label>
      <label className="flex min-h-11 items-end gap-2 pb-2 text-sm font-semibold text-slate-700"><input checked={approvedOnly} className="size-4" onChange={event => setApprovedOnly(event.target.checked)} type="checkbox" /> 승인 모델만</label>
    </div>
    {error && !dialog && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
    {notice && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">{notice}</p>}
    {loading ? <p className="p-8 text-center text-sm text-slate-500">모델을 불러오는 중입니다.</p> : filtered.length ? <div className="space-y-3">
      {filtered.map(model => <ModelCard key={model.modelId} model={model} safetyConfigured={safetyConfigured} onEdit={() => openModel(model)} onPrice={() => openPrice(model)} onHistory={() => setDialog({ kind: "history", model })} />)}
    </div> : <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">{models.length ? "검색 조건에 맞는 모델이 없습니다." : "등록된 모델이 없습니다. 모델 등록을 이용하세요."}</div>}

    {dialog?.kind === "model" && <Modal title={dialog.model ? "모델 수정" : "모델 등록"} close={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={event => void submitModel(event)}>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {!dialog.model && <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">현재 API 키 모델 검색</strong><button className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50" disabled={busy || keyConfigured === false} onClick={() => void refreshDiscovery()} type="button">API 모델 목록 조회 / 새로고침</button></div>
            {keyConfigured === false && <p className="text-sm text-amber-800">API 키가 등록되지 않았습니다. 직접 입력은 가능합니다.</p>}
            {keyConfigured === null && <p className="text-xs text-slate-500">API 키 상태를 확인 중이거나 확인할 수 없습니다.</p>}
            <input aria-label="API 모델 검색" className={inputClass} placeholder="모델명 또는 API 모델 ID 검색" value={catalogSearch} onChange={event => setCatalogSearch(event.target.value)} />
            <ul className="max-h-44 space-y-1 overflow-y-auto">{searchedDiscoveries.map(modelId => <li className="flex items-center justify-between gap-2 rounded bg-slate-50 p-2 text-sm" key={modelId}><span className="min-w-0 break-all">{models.find(model => model.modelId === modelId)?.displayName && <>{models.find(model => model.modelId === modelId)?.displayName} · </>}{modelId}</span><button className="shrink-0 rounded border border-slate-300 px-2 py-1 disabled:opacity-50" disabled={registeredIds.has(modelId)} onClick={() => setModelDraft(draft => ({ ...draft, modelId, displayName: modelId }))} type="button">{registeredIds.has(modelId) ? "등록됨" : "선택"}</button></li>)}</ul>
            {!searchedDiscoveries.length && <p className="text-xs text-slate-500">조회된 모델이 없습니다. API 목록을 조회하거나 ID를 직접 입력하세요.</p>}
            <p className="text-xs text-slate-500">목록 조회와 등록은 텍스트 지원이나 사용 승인과 별개입니다. 새 모델은 OFF로 등록됩니다.</p>
          </div>}
          {!dialog.model && <Field label="실제 API 모델 ID"><input autoComplete="off" className={inputClass} maxLength={160} onChange={event => setModelDraft({ ...modelDraft, modelId: event.target.value })} pattern="[A-Za-z0-9_.:-]{1,160}" required value={modelDraft.modelId} /></Field>}
          {dialog.model && <p className="rounded-lg bg-slate-50 p-3 text-sm">API 모델 ID <code className="break-all font-semibold">{dialog.model.modelId}</code><span className="ml-2 text-xs text-slate-500">등록 후 변경할 수 없습니다.</span></p>}
          <Field label="모델 표시 이름"><input className={inputClass} maxLength={160} onChange={event => setModelDraft({ ...modelDraft, displayName: event.target.value })} required value={modelDraft.displayName} /></Field>
          <Field label="설명 및 비고"><textarea className={`${inputClass} min-h-20 py-2`} maxLength={5000} onChange={event => setModelDraft({ ...modelDraft, notes: event.target.value })} value={modelDraft.notes} /></Field>
          {dialog.model && <>
            <label className="flex min-h-11 items-center gap-3 rounded-lg bg-slate-50 px-3 text-sm"><input checked={modelDraft.textVerified} onChange={event => setModelDraft({ ...modelDraft, textVerified: event.target.checked })} type="checkbox" />Responses API 텍스트 생성 지원 확인</label>
            {modelDraft.textVerified && <div className="grid gap-3 sm:grid-cols-2"><Field label="공식 모델 정보 출처"><input className={inputClass} maxLength={500} onChange={event => setModelDraft({ ...modelDraft, textSource: event.target.value })} required type="url" value={modelDraft.textSource} /></Field><Field label="확인 일자"><input className={inputClass} max={today()} onChange={event => setModelDraft({ ...modelDraft, textVerifiedAt: event.target.value })} required type="date" value={modelDraft.textVerifiedAt} /></Field></div>}
            <Field label="지원 종료일 (선택)"><input className={inputClass} onChange={event => setModelDraft({ ...modelDraft, shutdownAt: event.target.value })} type="date" value={modelDraft.shutdownAt} /></Field>
            <div className="grid gap-2 sm:grid-cols-3"><Toggle label="전체 사용 허용" checked={modelDraft.enabled} onChange={value => setModelDraft({ ...modelDraft, enabled: value })} /><Toggle label="주문 도우미" checked={modelDraft.orderEnabled} onChange={value => setModelDraft({ ...modelDraft, orderEnabled: value })} /><Toggle label="양방향 통역" checked={modelDraft.translationEnabled} onChange={value => setModelDraft({ ...modelDraft, translationEnabled: value })} /></div>
            <p className="text-xs text-slate-500">신규 등록 모델은 모든 사용 승인 스위치가 OFF이며, 사용을 켤 때 서버에서 승인 조건을 다시 확인합니다.</p>
          </>}
          {error && <ErrorBox error={error} conflict={conflict} onReload={() => { close(); void reload(); }} />}
        </div>
        <ModalActions busy={busy} close={close} submitLabel="저장" />
      </form>
    </Modal>}

    {dialog?.kind === "price" && <Modal title={`${dialog.model.displayName} 가격 승인`} close={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={event => void submitPrice(event)}>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <p className="break-all rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{dialog.model.modelId} · USD / 100만 토큰 · Standard</p>
          {changedPrice && <div className="rounded-lg border border-slate-200 p-3 text-sm"><strong>현재 승인 가격</strong><p className="mt-1">입력 {decimal(changedPrice.inputUsd)} · 캐시 {changedPrice.cacheStatus === "UNSUPPORTED" ? "미지원" : decimal(changedPrice.cachedInputUsd)} · 출력 {decimal(changedPrice.outputUsd)}</p></div>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label="입력 USD / 1M"><input className={inputClass} inputMode="decimal" pattern="(?:0|[1-9]\d{0,10})(?:\.\d{1,9})?" required value={priceDraft.inputUsd} onChange={event => setPriceDraft({ ...priceDraft, inputUsd: event.target.value })} /></Field><Field label="출력 USD / 1M"><input className={inputClass} inputMode="decimal" pattern="(?:0|[1-9]\d{0,10})(?:\.\d{1,9})?" required value={priceDraft.outputUsd} onChange={event => setPriceDraft({ ...priceDraft, outputUsd: event.target.value })} /></Field></div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label="캐시 입력 가격"><input className={inputClass} disabled={priceDraft.cacheStatus === "UNSUPPORTED"} inputMode="decimal" pattern="(?:0|[1-9]\d{0,10})(?:\.\d{1,9})?" required={priceDraft.cacheStatus === "PRICED"} value={priceDraft.cacheStatus === "UNSUPPORTED" ? "" : priceDraft.cachedInputUsd} onChange={event => setPriceDraft({ ...priceDraft, cachedInputUsd: event.target.value })} /></Field><Field label="캐시 상태"><select className={inputClass} value={priceDraft.cacheStatus} onChange={event => setPriceDraft({ ...priceDraft, cacheStatus: event.target.value as PriceDraft["cacheStatus"], cachedInputUsd: "" })}><option value="PRICED">별도 가격 확인</option><option value="UNSUPPORTED">캐시 미지원</option></select></Field></div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label="가격 확인 일자"><input className={inputClass} max={today()} required type="date" value={priceDraft.verifiedAt} onChange={event => setPriceDraft({ ...priceDraft, verifiedAt: event.target.value })} /></Field><Field label="서비스 등급"><input className={inputClass} disabled value="Standard" /></Field></div>
          <Field label="공식 가격 출처"><input className={inputClass} maxLength={500} required type="url" value={priceDraft.sourceUrl} onChange={event => setPriceDraft({ ...priceDraft, sourceUrl: event.target.value })} /></Field>
          <Field label="가격 조건 및 확인 메모"><textarea className={`${inputClass} min-h-20 py-2`} maxLength={500} minLength={10} required value={priceDraft.conditions} onChange={event => setPriceDraft({ ...priceDraft, conditions: event.target.value })} /></Field>
          {comparison && <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">변경 비교: {({ INCREASE: "인상", DECREASE: "인하", SAME: "동일", CONDITIONS_CHANGED: "조건 변경", INVALID: "입력 확인 필요" })[comparison]}</p>}
          {changedPrice && <div className="text-xs text-slate-600">{([ ["입력",changedPrice.inputUsd,priceDraft.inputUsd], ["캐시",changedPrice.cachedInputUsd,priceDraft.cachedInputUsd], ["출력",changedPrice.outputUsd,priceDraft.outputUsd] ] as const).map(([label,oldValue,newValue])=>{const delta=compareExactModelUsd(oldValue,newValue);return <p key={label}>{label}: {delta ? `${delta.amountDelta} · ${delta.percentageDelta ?? "변동률 없음"}` : "비교 불가"}</p>;})}</div>}
          <p className="rounded-lg bg-slate-50 p-3 text-xs">지원 범위: Standard 텍스트 요청, 입력 272K 이하, 캐시 입력 단가 확인, 해당 요청에 추가 과금 없음. 캐시 미지원 또는 추가 과금이 있는 조건은 승인되지 않습니다.</p>
          <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><input checked={priceDraft.boundedRatesVerified} className="mt-0.5" onChange={event => setPriceDraft({ ...priceDraft, boundedRatesVerified: event.target.checked })} required type="checkbox" /><span>공식 가격표에서 USD/100만 토큰 단가와 위 요청 조건, 추가 과금 없음을 직접 확인하고 가격을 승인합니다.</span></label>
          <p className="text-xs text-slate-500">같은 가격과 조건은 기존 버전을 유지합니다. 안전 상한 또는 접근이 미확인 상태면 호출은 계속 차단됩니다.</p>
          {error && <ErrorBox error={error} conflict={conflict} onReload={() => { close(); void reload(); }} />}
        </div>
        <ModalActions busy={busy} close={close} submitLabel="새 가격 승인" />
      </form>
    </Modal>}

    {dialog?.kind === "history" && <Modal title={`${dialog.model.displayName} 가격 이력`} close={close}>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <p className="break-all text-xs text-slate-500">{dialog.model.modelId} · 과거 가격은 조회 전용입니다.</p>
        {[...dialog.model.prices].sort((a, b) => b.priceVersion - a.priceVersion).map(price => <article className="rounded-xl border border-slate-200 p-3" key={price.priceVersion}>
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>버전 {price.priceVersion}{price.priceVersion === dialog.model.currentPriceVersion && <span className="ml-2 rounded bg-green-100 px-2 py-1 text-xs text-green-800">현재 적용</span>}</strong><span className="text-xs text-slate-600">{price.approvalStatus === "APPROVED" ? "승인" : price.approvalStatus === "RETIRED" ? "종료" : "초안"}</span></div>
          <p className="mt-2 text-sm">입력 {decimal(price.inputUsd)} · 캐시 {price.cacheStatus === "UNSUPPORTED" ? "미지원" : decimal(price.cachedInputUsd)} · 출력 {decimal(price.outputUsd)} <span className="text-xs text-slate-500">USD / 1M</span></p>
          <p className="mt-1 text-xs text-slate-600">적용 기간: {dateTime(price.effectiveFrom)} ~ {dateTime(price.effectiveUntil)}</p>
          <p className="mt-1 text-xs text-slate-600">가격 확인: {dateValue(price.verifiedAt)} · 서비스 등급: {price.serviceTier === "default" ? "Standard" : price.serviceTier}</p>
          <p className="mt-1 break-words text-xs text-slate-600">조건: {price.conditions}</p>
          <a className="mt-1 inline-block break-all text-xs text-blue-700 underline" href={price.sourceUrl} rel="noreferrer" target="_blank">{price.sourceUrl}</a>
          <p className="mt-1 text-xs text-slate-500">승인 관리자 ID: {price.approvedByStaffId ?? "미확인"} · 승인 일시: {dateTime(price.approvedAt)}</p>
        </article>)}
        {!dialog.model.prices.length && <p className="py-8 text-center text-sm text-slate-500">저장된 가격 이력이 없습니다.</p>}
      </div>
      <div className="border-t border-slate-200 p-3 text-right"><button className="min-h-11 rounded-lg bg-slate-100 px-5 font-semibold" onClick={close} type="button">닫기</button></div>
    </Modal>}
    {capDialog && <Modal title="모델 가격 안전 상한 수정" close={closeSafetyCaps}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={event => void submitSafetyCaps(event)}>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">빈 값은 미설정이며 해당 가격 유형이 적용되는 모델 호출을 차단합니다. 0은 실제 0달러 상한입니다. 기존 모델 선택값은 이 설정을 바꿔도 유지됩니다.</p>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="최대 입력 USD / 1M"><input className={inputClass} inputMode="decimal" pattern="(?:0|[1-9]\d{0,10})(?:\.\d{1,9})?" placeholder="미설정" value={capDraft.maxInputUsd} onChange={event => setCapDraft({ ...capDraft, maxInputUsd:event.target.value })} /></Field>
            <Field label="최대 캐시 입력 USD / 1M"><input className={inputClass} inputMode="decimal" pattern="(?:0|[1-9]\d{0,10})(?:\.\d{1,9})?" placeholder="미설정" value={capDraft.maxCachedInputUsd} onChange={event => setCapDraft({ ...capDraft, maxCachedInputUsd:event.target.value })} /></Field>
            <Field label="최대 출력 USD / 1M"><input className={inputClass} inputMode="decimal" pattern="(?:0|[1-9]\d{0,10})(?:\.\d{1,9})?" placeholder="미설정" value={capDraft.maxOutputUsd} onChange={event => setCapDraft({ ...capDraft, maxOutputUsd:event.target.value })} /></Field></div>
          {error && <ErrorBox error={error} conflict={conflict} onReload={() => { closeSafetyCaps(); void reload(); }} />}
        </div><ModalActions busy={busy} close={closeSafetyCaps} submitLabel="상한 저장" />
      </form>
    </Modal>}
  </section>;
}

const inputClass = "min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100";
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="block min-w-0 text-sm font-semibold text-slate-700">{label}<div className="mt-1">{children}</div></label>; }
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) { return <label className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm"><input checked={checked} onChange={event => onChange(event.target.checked)} type="checkbox" />{label}</label>; }
function Modal({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) { return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/55 p-3" onClick={close}><section aria-modal="true" className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={event => event.stopPropagation()} role="dialog"><header className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3"><h2 className="text-lg font-extrabold">{title}</h2><button aria-label="닫기" className="min-h-10 min-w-10 rounded-lg text-xl text-slate-500" onClick={close} type="button">×</button></header>{children}</section></div>; }
function ModalActions({ busy, close, submitLabel }: { busy: boolean; close: () => void; submitLabel: string }) { return <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-slate-200 p-3"><button className="min-h-12 rounded-lg bg-slate-100 font-bold" disabled={busy} onClick={close} type="button">취소</button><button className="min-h-12 rounded-lg bg-blue-700 font-bold text-white disabled:opacity-50" disabled={busy} type="submit">{busy ? "저장 중…" : submitLabel}</button></div>; }
function ErrorBox({ error, conflict, onReload }: { error: string; conflict: boolean; onReload: () => void }) { return <div className="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}{conflict && <div className="mt-2 flex flex-wrap items-center gap-2"><span>다른 관리자가 먼저 변경했습니다. 최신 정보를 다시 불러오고 확인해 주세요.</span><button className="min-h-9 rounded border border-red-300 px-2 font-semibold" onClick={onReload} type="button">최신 정보 다시 불러오기</button></div>}</div>; }
function ModelCard({ model, safetyConfigured, onEdit, onPrice, onHistory }: { model: ManagedModel; safetyConfigured: boolean; onEdit: () => void; onPrice: () => void; onHistory: () => void }) {
  const price = currentPrice(model);
  const pendingReview = [...model.priceReviews].filter(review => review.status === "PENDING").sort((a,b)=>b.reviewId-a.reviewId)[0];
  return <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex flex-col justify-between gap-3 sm:flex-row"><div className="min-w-0"><h2 className="text-lg font-bold text-slate-900">{model.displayName}</h2><code className="mt-1 block break-all text-xs text-slate-500">{model.modelId}</code></div><div className="flex flex-wrap gap-2"><button className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold" onClick={onEdit} type="button">수정</button><button className="min-h-10 rounded-lg border border-blue-300 px-3 text-sm font-semibold text-blue-800" onClick={onPrice} type="button">가격 변경</button><button className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold" onClick={onHistory} type="button">가격 이력</button></div></div>
    <div className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3"><p>입력 <strong>{decimal(price?.inputUsd)}</strong></p><p>캐시 입력 <strong>{price?.cacheStatus === "UNSUPPORTED" ? "미지원" : decimal(price?.cachedInputUsd)}</strong></p><p>출력 <strong>{decimal(price?.outputUsd)}</strong></p></div>
    <p className="mt-2 text-xs text-slate-600">USD / 100만 토큰 · {price?.serviceTier === "default" ? "Standard" : price?.serviceTier ?? "등급 미확인"} · 가격 확인 {dateValue(price?.verifiedAt ?? null)} · 승인 버전 {price?.priceVersion ?? "없음"}</p>
    {model.manualConfirmation ? <p className="mt-1 text-xs text-slate-600">관리자 수동 확인: {model.manualConfirmation.verifiedAt} · 직원 {model.manualConfirmation.staffId} · {dateTime(model.manualConfirmation.confirmedAt)} · <a className="text-blue-700 underline" href={model.manualConfirmation.sourceUrl} target="_blank" rel="noreferrer">확인 출처</a></p> : <p className="mt-1 text-xs text-amber-700">관리자 수동 가격 확인 없음</p>}
    {model.manualConfirmation?.conditions && <p className="mt-1 break-words text-xs text-slate-600">확인 메모: {model.manualConfirmation.conditions}</p>}
    <p className="mt-1 text-xs text-slate-600">가격 안전 상한: {model.orderPolicyReasons.includes("SAFETY_CAPS_UNSET") ? "미설정" : model.orderPolicyReasons.includes("PRICE_CAP_EXCEEDED") ? "초과 또는 확인 불가" : price ? "상한 이내" : "가격 미확인"}</p>
    {price?.conditions && <p className="mt-1 break-words text-xs text-slate-600">적용 조건: {price.conditions}</p>}
    {pendingReview && <div><p className="mt-2 break-words text-xs text-red-700">기존 가격 검토: {pendingReview.reasonCode} · 기록 시각: {dateTime(pendingReview.checkedAt)} · 수동 가격 승인 시 확인이 필요합니다.</p>{pendingReview.confirmedAt && <p className="mt-1 text-xs text-slate-600">이전 관리자 확인 기록: 직원 {pendingReview.confirmedByStaffId} · {dateTime(pendingReview.confirmedAt)}</p>}</div>}
    <div className="mt-3 flex flex-wrap gap-2 text-xs"><Status label={`전체 ${model.enabled ? "승인 ON" : "OFF"}`} on={Boolean(model.enabled)} /><Status label={`주문 ${model.orderEnabled ? "ON" : "OFF"}`} on={Boolean(model.orderEnabled)} /><Status label={`통역 ${model.translationEnabled ? "ON" : "OFF"}`} on={Boolean(model.translationEnabled)} /><Status label={`접근 ${model.accessStatus === "AVAILABLE" ? "확인" : "미확인"}`} on={model.accessStatus === "AVAILABLE"} /><Status label={`텍스트 ${model.textVerified ? "확인" : "미확인"}`} on={Boolean(model.textVerified)} /></div>
    <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>실제 API 호출</strong><span className={model.callable ? "font-bold text-green-700" : "font-bold text-red-700"}>{model.callable ? "가능" : "차단"}</span></div>{!model.callable && <p className="mt-1 text-xs text-slate-600">{policyReason(model, safetyConfigured)}</p>}</div>
    {model.notes && <p className="mt-2 whitespace-pre-wrap break-words text-xs text-slate-500">{model.notes}</p>}
  </article>;
}
function Status({ label, on }: { label: string; on: boolean }) { return <span className={`rounded-full px-2.5 py-1 font-semibold ${on ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-600"}`}>{label}</span>; }
