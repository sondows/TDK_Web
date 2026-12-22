"use client";
import {useState} from "react";
import {estimateAiQuestionCost,formatUsdMicro,formatWon} from "@/lib/ai-model-cost-estimate";
type Model={id:string;name:string;inputUsd:string|null;outputUsd:string|null;priceApproved:boolean;priceRecordApproved:boolean;priceVersion:number|null;verifiedAt:string|null};
export default function AiApprovedCostCalculator({models,selectedModelId,exchangeRateWon,onExchangeRateChange}:{models:Model[];selectedModelId:string|null;exchangeRateWon:number|null;onExchangeRateChange?:(rate:number|null)=>void}) {
  const [inputTokens,setInputTokens]=useState(5000),[outputTokens,setOutputTokens]=useState(500),[questionsPerDay,setQuestionsPerDay]=useState(100),[rate,setRate]=useState(exchangeRateWon??1450);
  const model=models.find(item=>item.id===selectedModelId);
  const estimateRate=onExchangeRateChange?exchangeRateWon??1450:rate;
  const estimate=model?.priceRecordApproved ? estimateAiQuestionCost(model,{inputTokens,outputTokens,questionsPerDay,exchangeRateWon:estimateRate}) : null;
  return <fieldset className="rounded-xl border border-slate-200 p-3"><legend className="px-1 font-bold">예상 사용 비용</legend>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{([["입력 토큰",inputTokens,setInputTokens,0,10000000],["출력 토큰",outputTokens,setOutputTokens,0,10000000],["하루 질문",questionsPerDay,setQuestionsPerDay,0,1000000]] as const).map(([label,value,setter,min,max])=><label className="min-w-0 text-xs text-slate-600" key={label}>{label}<input className="mt-1 min-h-10 w-full min-w-0 rounded-lg border px-2 text-right" type="number" min={min} max={max} step="1" value={value} onChange={event=>setter(event.target.value===""?0:Number(event.target.value))}/></label>)}
      <label className="min-w-0 text-xs text-slate-600">참고 환율 (원/USD)<input className="mt-1 min-h-10 w-full min-w-0 rounded-lg border px-2 text-right" type="number" min={1} max={1000000} step={1}
        placeholder="1450 (참고)" value={onExchangeRateChange?exchangeRateWon??"":rate}
        onChange={event=>{const value=event.target.value===""?null:Number(event.target.value);if(onExchangeRateChange)onExchangeRateChange(value);else setRate(value??0);}}/></label>
    </div>
    {onExchangeRateChange&&<p className="mt-1 text-xs text-slate-600">환율을 설정하고 모델 및 서비스 설정을 저장하면 실제 사용량의 원화 환산에도 적용합니다. 미설정 시 예상 비용에만 1,450원을 사용합니다.</p>}
    <p className="mt-2 text-xs text-slate-500">계산용 참고값입니다. 월간은 30일이며 캐시 할인·세금·도구 추가 요금은 제외합니다. 추론 수준에 따라 실제 출력과 비용이 달라질 수 있습니다.</p>
    {model ? estimate ? <><p className="mt-2 text-sm">{model.name} · 저장 가격 버전 {model.priceVersion}{!model.priceApproved && " · 재승인 전 참고값"}</p><div className="mt-2 grid gap-2 text-sm sm:grid-cols-3"><p>질문 1회 <strong>{formatUsdMicro(estimate.questionUsdMicro)} / {formatWon(estimate.questionWon)}</strong></p><p>하루 <strong>{formatWon(estimate.dailyWon)}</strong></p><p>한 달 <strong>{formatWon(estimate.monthlyWon)}</strong></p></div></> : <p className="mt-2 text-sm">저장 가격이나 입력값 확인이 필요합니다.</p> : <p className="mt-2 text-sm text-slate-500">QR AI 도우미 모델을 선택해 주세요.</p>}
  </fieldset>;
}
