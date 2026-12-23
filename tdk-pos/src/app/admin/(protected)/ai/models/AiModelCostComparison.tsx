"use client";
import {forwardRef,useCallback,useEffect,useImperativeHandle,useMemo,useRef,useState} from "react";
import {readJsonResponse} from "@/lib/api-response";
import {formatAiCostScore,rankAiCostModels,type AiCostBasis,type AiCostModel} from "@/lib/ai-model-cost-estimate";
import type {OpenAiStandardPrice} from "@/lib/openai-standard-pricing";
import type {OpenAiTextModel} from "@/lib/openai-text-catalog";
import {parseModelUsd} from "@/lib/ai-model-policy";

type Result<T>={data:T;checkedAt:string;source:string};
type Attempt={attemptedAt:string;priceStatus:"OK"|"FAILED";modelStatus:"OK"|"FAILED";reviewStatus?:"OK"|"FAILED"|"NOT_CHECKED";flagged?:number};
type LookupPayload={success?:boolean;message?:string;prices?:Result<OpenAiStandardPrice[]>|null;models?:Result<OpenAiTextModel[]>|null;attempt?:Attempt|null;reviews?:{status:string;flagged:number}};
type Props={registered:{id:string;name:string;inputUsd:string|null;cachedInputUsd:string|null;outputUsd:string|null}[];discoveredModelIds:string[];selectedModelId:string|null;onBusyChange:(busy:boolean)=>void;onReviewsChanged:()=>void};
export type ComparisonHandle={refresh:()=>void};
const labels:Record<AiCostBasis,string>={estimate:"예상 비용",input:"입력",cached:"캐시",output:"출력"};
const assumptions={inputTokens:5000,outputTokens:500,questionsPerDay:100,exchangeRateWon:1450};
const time=(value:string)=>new Date(value).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"});

const AiModelCostComparison=forwardRef<ComparisonHandle,Props>(function AiModelCostComparison({registered,discoveredModelIds,selectedModelId,onBusyChange,onReviewsChanged},ref) {
  const [prices,setPrices]=useState<Result<OpenAiStandardPrice[]>|null>(null),[catalog,setCatalog]=useState<Result<OpenAiTextModel[]>|null>(null);
  const [attempt,setAttempt]=useState<Attempt|null>(null);
  const [status,setStatus]=useState("조회 기록 없음"),[basis,setBasis]=useState<AiCostBasis>("estimate");
  const lock=useRef(false),readEpoch=useRef(0);
  useEffect(()=>{
    const controller=new AbortController(),epoch=readEpoch.current;
    void fetch("/api/admin/ai/pricing",{cache:"no-store",signal:controller.signal}).then(async response=>{
      const result=await readJsonResponse(response,response.url,"저장된 공식 정보") as LookupPayload;
      if(!response.ok||!result.success)throw new Error(result.message || "저장된 조회 결과를 불러오지 못했습니다.");
      if(!controller.signal.aborted && readEpoch.current===epoch){setPrices(result.prices??null);setCatalog(result.models??null);setAttempt(result.attempt??null);
        setStatus(result.attempt ? result.attempt.priceStatus==="OK"&&result.attempt.modelStatus==="OK" ? "저장된 성공 결과" : "마지막 조회 일부 또는 전체 실패 · 저장된 성공 결과 표시" : "조회 기록 없음");}
    }).catch(()=>{if(!controller.signal.aborted && readEpoch.current===epoch)setStatus("저장된 조회 결과를 불러오지 못했습니다.");});
    return ()=>controller.abort();
  },[]);
  const refresh=useCallback(async()=>{
    if(lock.current)return;lock.current=true;readEpoch.current++;onBusyChange(true);setStatus("조회 중…");
    try {
      const response=await fetch("/api/admin/ai/pricing",{method:"POST"});
      const result=await readJsonResponse(response,response.url,"공식 모델·가격 조회") as LookupPayload;
      if(!response.ok||!result.success) throw new Error(result.message || "공식 정보를 확인하지 못했습니다.");
      setPrices(result.prices??null);setCatalog(result.models??null);setAttempt(result.attempt??null);
      if(result.reviews?.flagged)onReviewsChanged();
      const modelOk=result.attempt?.modelStatus==="OK",priceOk=result.attempt?.priceStatus==="OK";
      setStatus((modelOk&&priceOk ? "정상 조회 완료" : !modelOk&&!priceOk ? "조회 실패 · 마지막 성공 결과 유지" : `일부 조회 완료 · ${priceOk ? "모델 목록 조회 실패" : "가격 조회 실패"} · 마지막 성공 결과 유지`) + (result.reviews?.status==="FAILED" ? " · 승인 가격 변경 확인 실패" : result.reviews?.status==="NOT_CHECKED" ? " · 등록 모델 재승인 검사 미실행" : result.reviews?.flagged ? ` · ${result.reviews.flagged}개 모델 재승인 필요` : ""));
    } catch(error) {setStatus(`${error instanceof Error?error.message:"조회 실패"} · 이전 성공 결과가 있으면 유지`);}
    finally {lock.current=false;onBusyChange(false);}
  },[onBusyChange,onReviewsChanged]);
  useImperativeHandle(ref,()=>({refresh:()=>void refresh()}),[refresh]);
  const candidates=useMemo<AiCostModel[]>(()=>{
    if(!catalog||!prices)return [];
    const catalogMap=new Map(catalog.data.map(model=>[model.modelId,model.name]));
    return prices.data.flatMap(price=>{
      const name=catalogMap.get(price.modelId);if(!name)return [];
      return [{id:price.modelId,name,inputUsd:price.inputUsd,cachedInputUsd:price.cachedInputUsd,outputUsd:price.outputUsd,cacheStatus:price.cacheStatus,
        priceVerified:true,priceVersion:null,verifiedAt:prices.checkedAt,source:prices.source,discovered:true,orderSelectable:false}];
    });
  },[catalog,prices]);
  const all=useMemo(()=>rankAiCostModels(candidates,basis,assumptions,candidates.length),[candidates,basis]);
  const top=all.slice(0,5), registeredIds=new Set(registered.map(model=>model.id));
  const selectedRank=all.find(row=>row.model.id===selectedModelId)?.rank??null;
  const extra=all.filter(row=>registeredIds.has(row.model.id)&&!top.some(item=>item.model.id===row.model.id));
  const rows=[...top,...extra], max=rows.reduce((n,row)=>row.score>n?row.score:n,BigInt(0));
  const missing=registered.filter(model=>!rows.some(row=>row.model.id===model.id));
  const changes=registered.flatMap(model=>{const official=prices?.data.find(price=>price.modelId===model.id);if(!official)return [];
    const differs=([ [model.inputUsd,official.inputUsd], [model.outputUsd,official.outputUsd], [model.cachedInputUsd,official.cachedInputUsd] ] as const)
      .some(([saved,current])=>saved!==null&&current!==null&&parseModelUsd(saved)!==parseModelUsd(current));return differs?[model]:[];});
  const accountIds=new Set(discoveredModelIds);
  return <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
    <details><summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 font-bold"><span>저비용 AI 모델 TOP 5</span><span className="text-xs font-semibold text-slate-600">현재 모델 {selectedRank?`${selectedRank}위`:"순위 미확인"}</span></summary><div className="pt-2">
    <p className="mt-1 text-xs text-slate-600">{status} · 확인된 일반 텍스트 모델 중 비교 가능한 {candidates.length}개 · Standard 단기 문맥 기준</p>
    {attempt&&<p className="mt-1 text-xs text-slate-500">마지막 조회 시도 {time(attempt.attemptedAt)} · 모델 {attempt.modelStatus==="OK"?"성공":"실패"} · 가격 {attempt.priceStatus==="OK"?"성공":"실패"} · 재승인 검사 {attempt.reviewStatus==="OK"?`완료${attempt.flagged?` (${attempt.flagged}건)`:""}`:attempt.reviewStatus==="FAILED"?"실패":"미확인"}</p>}
    <p className="mt-1 text-xs text-slate-500">모델 목록 {catalog ? time(catalog.checkedAt) : "미확인"} · 가격표 {prices ? time(prices.checkedAt) : "미확인"} · <a className="text-blue-700 underline" href="https://developers.openai.com/api/docs/pricing" target="_blank" rel="noreferrer">공식 가격 출처</a></p>
    <p className="mt-1 text-xs text-slate-500">입력 5,000·출력 500토큰, 캐시 할인 없음. 세금·도구 및 기타 추가 요금 제외. 성능 순위가 아니며 모델·가격 정보는 일부만 확인될 수 있습니다. 각 조회 시각이 다르면 서로 다른 시점의 정보입니다.</p>
    <div className="mt-3 flex flex-wrap gap-2">{(["estimate","input","cached","output"] as const).map(item=><button key={item} aria-pressed={basis===item} className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${basis===item?"border-blue-700 bg-blue-700 text-white":"border-slate-300"}`} onClick={()=>setBasis(item)} type="button">{labels[item]}</button>)}</div>
    {!catalog||!prices ? <p className="mt-3 text-sm text-slate-500">상단의 최신 모델·가격 조회를 실행해 주세요. 공식 목록이나 가격을 확인하지 못하면 비교할 수 없습니다.</p> : <>
      {!rows.length&&<p className="mt-3 text-sm text-slate-500">이 기준에 필요한 공식 가격이 확인된 모델이 없습니다.</p>}
      <ol className="mt-3 space-y-2">{rows.map(row=>{const isRegistered=registeredIds.has(row.model.id);const pct=max===BigInt(0)?0:Number(row.score*BigInt(10000)/max)/100;
        return <li className="min-w-0 rounded-lg border border-slate-200 p-2" key={row.model.id}><div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm"><span className="min-w-0 break-all font-semibold">{row.rank}위 · {row.model.name} ({row.model.id}) {isRegistered?"· 등록":"· 미등록"}{row.model.id===selectedModelId?" · 현재 선택 모델":""}</span><span className="font-semibold">{formatAiCostScore(row.score,basis)}{basis==="estimate"?" / 질문":" / 100만 토큰"}</span></div><div className="mt-2 h-2 rounded-full bg-slate-100"><div className={`h-full rounded-full ${isRegistered?"bg-emerald-600":"bg-slate-400"}`} style={{width:`${pct}%`}} /></div><p className="mt-1 text-xs text-slate-500">계정 접근 {accountIds.has(row.model.id)?"목록 확인":"미확인"} · 최저가 대비 {row.cheapestMultiple===null?"비교 불가":`${row.cheapestMultiple.toFixed(2)}배`}{row.rank>5?" · 등록 모델 별도 비교":""}</p></li>;
      })}</ol>
      {missing.map(model=><p className="mt-2 text-sm text-amber-800" key={model.id}>등록 모델 {model.name} ({model.id}): 이 비교 기준의 공식 정보 미확인 · 순위 확인 불가</p>)}
      <div className="mt-3 max-w-full overflow-x-auto"><table className="w-full min-w-[560px] text-left text-xs"><thead><tr className="border-b"><th className="p-2">순위·모델</th><th className="p-2">입력 / 1M</th><th className="p-2">캐시 / 1M</th><th className="p-2">출력 / 1M</th><th className="p-2">예상 / 질문</th></tr></thead><tbody>{rows.map(row=>{const estimated=rankAiCostModels([row.model],"estimate",assumptions)[0];return <tr className={`border-b ${registeredIds.has(row.model.id)?"text-emerald-800":""}`} key={row.model.id}><td className="p-2">{row.rank} · {row.model.name}</td><td className="p-2">${row.model.inputUsd}</td><td className="p-2">{row.model.cachedInputUsd===null?"미확인":`$${row.model.cachedInputUsd}`}</td><td className="p-2">${row.model.outputUsd}</td><td className="p-2">{estimated?formatAiCostScore(estimated.score,"estimate"):"미확인"}</td></tr>;})}{missing.map(model=><tr key={model.id} className="border-b text-emerald-800"><td className="p-2">— · {model.name}</td><td colSpan={4} className="p-2">이 비교 기준의 공식 정보 미확인</td></tr>)}</tbody></table></div>
    </>}
    <p className="mt-2 text-xs text-slate-500">서버에 저장된 마지막 성공 조회값입니다. 승인 가격은 자동 변경되지 않으며 확인된 가격 차이는 재승인 대상으로 표시됩니다.</p>
    {changes.map(model=><p key={model.id} className="mt-2 text-sm text-amber-800">{model.name}: 공식 조회 가격과 저장 가격이 다릅니다. 가격 확인과 재승인 상태를 확인해 주세요.</p>)}
    </div></details>
  </section>;
});
export default AiModelCostComparison;
