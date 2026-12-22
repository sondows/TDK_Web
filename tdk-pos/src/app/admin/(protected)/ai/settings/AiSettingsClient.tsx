"use client";
import {useEffect,useRef,useState} from "react";
import {readJsonResponse} from "@/lib/api-response";
import {AI_DEFAULTS,AI_NUMBER_RANGES,validStoredAiSettings,type AiSettings,type AiSettingKey} from "@/lib/ai-settings-model";
import {AI_REASONING_EFFORTS,type AiReasoningEffort} from "@/lib/ai-reasoning-effort";
import AiApprovedCostCalculator from "./AiApprovedCostCalculator";
import AiCostSummary from "./AiCostSummary";
import AiAssistantPolicySettings from "./AiAssistantPolicySettings";

type Model={id:string;name:string;inputUsd:string|null;cachedInputUsd:string|null;outputUsd:string|null;cacheStatus:string|null;
  priceVersion:number|null;priceApproved:boolean;priceRecordApproved:boolean;priceApprovalStatus:"APPROVED"|"APPROVAL_REQUIRED"|"REAPPROVAL_REQUIRED";accessStatus:string;verifiedAt:string|null;approvedAt:string|null;
  reasoningEfforts:string[];orderSelectable:boolean;translationSelectable:boolean;orderPermissionEnabled:boolean;translationPermissionEnabled:boolean;
  orderCallEligible:boolean;translationCallEligible:boolean;orderReasons:string[];translationReasons:string[];orderCallReasons:string[];translationCallReasons:string[]};
type AdminSettings={enabled:boolean;descriptionModel:string|null;translationModel:string|null;descriptionEnabled:boolean;translationEnabled:boolean};
type AdminDraft=Pick<AdminSettings,"descriptionModel"|"translationModel"|"descriptionEnabled"|"translationEnabled">;
type State={settings:AiSettings;revision:number;apiReady:boolean;orderAvailable:boolean;translationAvailable:boolean;budgetEnforcementReady:boolean;paidModelTestEnabled:boolean;
  modelCatalog:{configured:boolean;lastLookup:{status:string;checkedAt:string}|null};modelOptions:Model[];adminSettings:AdminSettings;updatedAt:string|null;updatedByName:string|null};
type Payload=Partial<State>&{success?:boolean;message?:string};
type TestResult={question:string;answer:string|null;state:string;modelId:string|null;reasoningEffort:string|null;responseModel:string|null;durationMs:number|null;
  usage:{input:number|null;cachedInput:number|null;output:number|null;reasoning:number|null}|null;priceVersion:number|null;message:string|null};
const endpoint="/api/admin/ai/settings";
const reasonText:Record<string,string>={ADMIN_APPROVAL_REQUIRED:"모델 사용 또는 목적별 권한 확인 필요",MODEL_DISABLED:"모델 사용 OFF",API_ACCESS_UNCONFIRMED:"API 접근 미확인",TEXT_SUPPORT_UNCONFIRMED:"텍스트 지원 미확인",PRICE_UNCONFIRMED:"가격 승인 확인 필요",PRICE_APPROVAL_REQUIRED:"가격 승인 필요",PRICE_REAPPROVAL_REQUIRED:"가격 재승인 필요",MODEL_SHUTDOWN:"지원 종료",MODEL_NOT_REGISTERED:"등록되지 않은 모델"};
const effortNames:Record<AiReasoningEffort,string>={none:"None — 추론 없음",low:"Low — 낮음",medium:"Medium — 보통",high:"High — 높음",xhigh:"Extra High — 매우 높음",max:"Max — 최대"};
const priceStatus:Record<Model["priceApprovalStatus"],string>={APPROVED:"승인 완료",APPROVAL_REQUIRED:"승인 필요",REAPPROVAL_REQUIRED:"재승인 필요"};
const emptyAdmin:AdminDraft={descriptionEnabled:false,translationEnabled:false,descriptionModel:null,translationModel:null};
const timestamp=(value:string)=>new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"medium",timeStyle:"short"}).format(new Date(value));
const amount=(value:string|null)=>value===null?"미확인":`$${value}`;

export default function AiSettingsClient(){
  const [state,setState]=useState<State|null>(null),[draft,setDraft]=useState<AiSettings>({...AI_DEFAULTS}),[adminDraft,setAdminDraft]=useState<AdminDraft>(emptyAdmin);
  const [confirmOrder,setConfirmOrder]=useState(false),[confirmTranslation,setConfirmTranslation]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[conflict,setConflict]=useState(false);
  const [probeBusy,setProbeBusy]=useState(false),[testError,setTestError]=useState(""),[testResult,setTestResult]=useState<TestResult|null>(null),[testAt,setTestAt]=useState<string|null>(null);
  const [testQuestion,setTestQuestion]=useState("OK");
  const testRequest=useRef<{question:string;idempotencyKey:string}|null>(null);
  const lock=useRef(false),probeLock=useRef(false);
  function apply(data:State){setState(data);setDraft({...data.settings});setAdminDraft({descriptionEnabled:data.adminSettings.descriptionEnabled,translationEnabled:data.adminSettings.translationEnabled,descriptionModel:data.adminSettings.descriptionModel,translationModel:data.adminSettings.translationModel});setConfirmOrder(false);setConfirmTranslation(false);}
  useEffect(()=>{const controller=new AbortController();void fetch(endpoint,{cache:"no-store",signal:controller.signal}).then(async response=>{const payload=await readJsonResponse(response,response.url,"AI 설정") as Payload;if(!response.ok||!payload.success)throw new Error(payload.message||"설정을 불러오지 못했습니다.");if(!controller.signal.aborted)apply(payload as State);}).catch(cause=>{if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:"설정을 불러오지 못했습니다.");});return()=>controller.abort();},[]);
  async function reload(){if(lock.current)return;lock.current=true;setBusy(true);try{const response=await fetch(endpoint,{cache:"no-store"});const payload=await readJsonResponse(response,response.url,"AI 설정") as Payload;if(!response.ok||!payload.success)throw new Error(payload.message||"설정을 불러오지 못했습니다.");apply(payload as State);setConflict(false);setError("");}catch(cause){setError(cause instanceof Error?cause.message:"설정을 불러오지 못했습니다.");}finally{lock.current=false;setBusy(false);}}
  async function save(){
    if(!state||lock.current)return;
    if(!validStoredAiSettings({...draft})){setError("설정값의 범위와 숫자를 확인해 주세요.");return;}
    if(state.modelCatalog.lastLookup && state.modelCatalog.lastLookup.status!=="OK" && (draft.orderModel!==state.settings.orderModel || draft.translationModel!==state.settings.translationModel || confirmOrder || confirmTranslation)) {setError("최근 API 연결이 실패했습니다. 모델 목록 접근을 다시 확인해 주세요.");return;}
    const selected=state.modelOptions.find(model=>model.id===draft.orderModel);
    if(draft.orderModel && (draft.orderModel!==state.settings.orderModel || draft.orderReasoningEffort!==state.settings.orderReasoningEffort) && !selected?.reasoningEfforts.includes(draft.orderReasoningEffort)){setError("선택한 모델이 지원하는 추론 수준을 선택해 주세요.");return;}
    lock.current=true;setBusy(true);setError("");setNotice("");setConflict(false);
    try{
      const response=await fetch(endpoint,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({settings:draft,revision:state.revision,adminOptions:adminDraft,confirmOrderModel:confirmOrder,confirmTranslationModel:confirmTranslation})});
      const payload=await readJsonResponse(response,response.url,"AI 설정 저장") as Payload;
      if(!response.ok||!payload.success){setConflict(response.status===409);throw new Error(payload.message||"설정을 저장하지 못했습니다.");}
      const refreshed=await fetch(endpoint,{cache:"no-store"}).then(async r=>{if(!r.ok)throw new Error();return await readJsonResponse(r,r.url,"AI 설정") as Payload;}).catch(()=>null);
      if(refreshed?.success){apply(refreshed as State);setNotice("설정을 저장했습니다.");}
      else {setState(current=>current?{...current,...payload} as State:current);setConfirmOrder(false);setConfirmTranslation(false);setNotice("설정은 저장됐습니다. 최신 상태를 다시 불러와 주세요.");}
    }catch(cause){setError(cause instanceof Error?cause.message:"설정을 저장하지 못했습니다.");}finally{lock.current=false;setBusy(false);}
  }
  async function testSelected(){
    if(!state?.paidModelTestEnabled||!state.apiReady||!state.settings.orderModel||!testQuestion.trim()||probeLock.current||!window.confirm("저장된 모델로 테스트 요청 1회를 보냅니다. API 요금이 발생할 수 있습니다. 계속하시겠습니까?"))return;
    probeLock.current=true;setProbeBusy(true);setTestError("");
    try{
      if(testRequest.current?.question!==testQuestion)testRequest.current={question:testQuestion,idempotencyKey:crypto.randomUUID()};
      const response=await fetch("/api/admin/ai/settings/test",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(testRequest.current)});
      const result=await readJsonResponse(response,response.url,"모델 테스트") as Partial<TestResult>&{success?:boolean};
      if(!response.ok||!result.state)throw new Error(result.message||"테스트에 실패했습니다.");
      setTestResult(result as TestResult);setTestAt(new Date().toISOString());
      if(result.state==="SUCCEEDED"||result.state==="FAILED")testRequest.current=null;
    }catch(cause){setTestError(cause instanceof Error?cause.message:"테스트에 실패했습니다.");setTestAt(new Date().toISOString());setTestResult(null);}finally{probeLock.current=false;setProbeBusy(false);}
  }
  if(!state)return <section className="rounded-xl border p-4">{error?<p role="alert" className="text-red-700">{error}</p>:"AI 설정을 불러오는 중입니다."}</section>;
  const models=state.modelOptions,selected=models.find(model=>model.id===draft.orderModel),savedModel=models.find(model=>model.id===state.settings.orderModel);
  const translate=models.find(model=>model.id===draft.translationModel);
  const latestLookupFailed=Boolean(state.modelCatalog.lastLookup && state.modelCatalog.lastLookup.status!=="OK");
  const runtimeStatus=!state.settings.orderEnabled?"사용 중지":state.orderAvailable?"사용 가능":"사용 불가";
  const storedDirty=JSON.stringify(draft)!==JSON.stringify(state.settings)||JSON.stringify(adminDraft)!==JSON.stringify({descriptionEnabled:state.adminSettings.descriptionEnabled,translationEnabled:state.adminSettings.translationEnabled,descriptionModel:state.adminSettings.descriptionModel,translationModel:state.adminSettings.translationModel})||confirmOrder||confirmTranslation;
  function setValue<K extends AiSettingKey>(key:K,value:AiSettings[K]){setDraft(current=>({...current,[key]:value}));}
  function modelSelect(key:"orderModel"|"translationModel"){
    const current=draft[key];return <select aria-label={key==="orderModel"?"QR AI 도우미 모델":"통역 모델"} className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2" value={current??""} onChange={event=>{setValue(key,event.target.value||null);if(key==="orderModel")setConfirmOrder(false);else setConfirmTranslation(false);}}><option value="">미선택</option>
      {current&&!models.some(item=>item.id===current)&&<option value={current} disabled>{current} · 등록되지 않은 기존 선택</option>}
      {models.map(model=>{const ok=!latestLookupFailed&&(key==="orderModel"?model.orderSelectable:model.translationSelectable),reasons=key==="orderModel"?model.orderReasons:model.translationReasons;
        const reasoningReady=key!=="orderModel"||model.reasoningEfforts.length>0;
        return <option key={model.id} value={model.id} disabled={(!ok||!reasoningReady)&&current!==model.id}>{model.name} ({model.id}) · {ok?(reasoningReady?"선택 가능":"추론 수준 미확인"):latestLookupFailed?"최근 연결 실패 · 접근 재확인 필요":reasons.map(r=>reasonText[r]??"정책 확인 필요").join(" · ")||"사용 불가"}</option>;})}</select>;
  }
  function numberField(key:AiSettingKey,label:string,nullable=false,range:readonly number[]=[0,1000000000]){
    const value=draft[key];return <label className="block min-w-0 text-sm" key={key}>{label}<input className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-300 px-2 text-right" type="number" min={range[0]} max={range[1]} step="1" placeholder={nullable?"미설정":undefined} value={typeof value==="number"&&Number.isFinite(value)?value:""} onChange={event=>{const raw=event.target.value;setDraft(current=>({...current,[key]:raw===""?(nullable?null:NaN):Number(raw)}));}}/></label>;
  }
  return <section className="grid min-w-0 grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 xl:grid-cols-2">
    <fieldset className="min-w-0 space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4 xl:col-span-2"><legend className="px-1 font-bold">사용 모델 설정</legend>
      <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-semibold">QR AI 도우미 서비스 사용<input type="checkbox" className="size-5" checked={draft.orderEnabled} onChange={event=>setValue("orderEnabled",event.target.checked)}/></label>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2"><label className="min-w-0 text-sm">사용 모델{modelSelect("orderModel")}</label><label className="min-w-0 text-sm">추론 수준<select aria-label="QR AI 추론 수준" className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2" value={draft.orderReasoningEffort} onChange={event=>setValue("orderReasoningEffort",event.target.value as AiReasoningEffort)}>
        {!selected?.reasoningEfforts.includes(draft.orderReasoningEffort)&&<option value={draft.orderReasoningEffort} disabled>{draft.orderReasoningEffort} · 선택 모델 지원 미확인</option>}{AI_REASONING_EFFORTS.filter(effort=>selected?.reasoningEfforts.includes(effort)).map(effort=><option key={effort} value={effort}>{effortNames[effort]}</option>)}</select></label></div>
      {selected && !selected.orderPermissionEnabled && <label className="flex items-start gap-2 text-sm text-amber-800"><input type="checkbox" checked={confirmOrder} onChange={event=>setConfirmOrder(event.target.checked)}/><span>선택한 모델의 QR AI 도우미 사용을 허용합니다. 서비스 ON/OFF는 별도입니다.</span></label>}
      {selected?<div className="rounded-lg bg-slate-50 p-3"><p className="break-all text-sm font-semibold">{selected.name} · {selected.id}</p><div className="mt-2 grid grid-cols-1 gap-1 text-sm sm:grid-cols-3"><p>입력 {selected.priceRecordApproved?amount(selected.inputUsd):"미승인"}</p><p>캐시 {!selected.priceRecordApproved?"미승인":selected.cacheStatus==="UNSUPPORTED"?"미지원":amount(selected.cachedInputUsd)}</p><p>출력 {selected.priceRecordApproved?amount(selected.outputUsd):"미승인"}</p></div><p className="mt-1 text-xs text-slate-600">USD / 100만 토큰 · 저장 가격 버전 {selected.priceVersion??"없음"} · 승인일 {selected.approvedAt?timestamp(selected.approvedAt):"미확인"}</p><p className="mt-1 text-sm">모델 {selected.orderCallEligible?"사용 가능":"사용 불가"} · 가격 {priceStatus[selected.priceApprovalStatus]} · API 접근: {latestLookupFailed?"최근 연결 실패 · 접근 재확인 필요":selected.accessStatus==="AVAILABLE"?"확인 완료":"미확인"}</p>{!selected.orderCallEligible&&<p className="mt-1 text-xs text-amber-800">{selected.orderCallReasons.map(reason=>reasonText[reason]??reason).join(" · ")||"사용 조건 확인 필요"}</p>}</div>:<p className="text-sm text-slate-600">{draft.orderModel?`${draft.orderModel} · 등록되지 않은 기존 모델` : "모델 미선택"}</p>}
      <p className="text-sm">API 연결 <strong>{!state.apiReady?"키 등록 또는 사용 허용 필요":latestLookupFailed?"최근 연결 실패":state.modelCatalog.lastLookup?.status==="OK"?"확인 완료":"확인 전"}</strong> · 저장된 서비스 <strong>{runtimeStatus}</strong>{state.settings.orderEnabled&&!state.orderAvailable&&" · 서버 실행 승인 대기"}</p>
      <p className="text-xs text-slate-500">모델 사용 상태, 모델 지정 및 서비스 ON/OFF는 별개입니다. 변경 사항은 저장 전까지 적용되지 않습니다. <a className="text-blue-700 underline" href="/tdkadm/ai/models">AI 모델 관리</a></p>
      <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-semibold">기존 통역 설정</summary><div className="mt-2 space-y-2"><label className="flex min-h-11 items-center justify-between text-sm">통역 서비스 사용<input type="checkbox" checked={draft.translationEnabled} onChange={event=>setValue("translationEnabled",event.target.checked)}/></label><label className="block text-sm">통역 모델{modelSelect("translationModel")}</label>{translate&&!translate.translationPermissionEnabled&&<label className="flex items-start gap-2 text-sm text-amber-800"><input type="checkbox" checked={confirmTranslation} onChange={event=>setConfirmTranslation(event.target.checked)}/><span>선택한 모델의 통역 사용을 허용합니다. 서비스 활성화와 별도입니다.</span></label>}<p className="text-xs text-slate-500">저장된 통역 서비스: {!state.settings.translationEnabled?"사용 중지":state.translationAvailable?"사용 가능":"사용 불가"}</p></div></details>
      <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-semibold">기존 관리자 AI 설정</summary><div className="mt-2 space-y-2">{([["descriptionEnabled","AI 설명 생성"],["translationEnabled","외국어 자동 번역"]] as const).map(([key,label])=><label key={key} className="flex min-h-11 items-center justify-between text-sm">{label}<input type="checkbox" checked={adminDraft[key]} onChange={event=>setAdminDraft(current=>({...current,[key]:event.target.checked}))}/></label>)}{([["descriptionModel","설명 생성 모델"],["translationModel","자동 번역 모델"]] as const).map(([key,label])=><label key={key} className="block text-sm">{label}<select className="mt-1 min-h-11 w-full rounded-lg border px-2" value={adminDraft[key]??""} onChange={event=>setAdminDraft(current=>({...current,[key]:event.target.value||null}))}><option value="">미선택</option>{adminDraft[key]&&!models.some(model=>model.id===adminDraft[key])&&<option value={adminDraft[key]!}>{adminDraft[key]} · 기존 선택</option>}{models.map(model=><option key={model.id} value={model.id}>{model.name} ({model.id})</option>)}</select></label>)}</div></details>
      <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-semibold">서비스 이용 설정</summary><div className="mt-2 grid gap-3 sm:grid-cols-2">{numberField("orderTimeout","QR 요청 제한 시간 (초)",false,AI_NUMBER_RANGES.orderTimeout)}{numberField("translationTimeout","통역 요청 제한 시간 (초)",false,AI_NUMBER_RANGES.translationTimeout)}{numberField("retentionDays","채팅 보관 기간 (일)",false,AI_NUMBER_RANGES.retentionDays)}</div>{([["entranceEnabled","입구 QR AI 도우미"],["tableEnabled","테이블 QR AI 도우미"],["adminHistoryEnabled","관리자 채팅 조회 허용"]] as const).map(([key,label])=><label className="mt-2 flex min-h-10 items-center justify-between gap-2 text-sm" key={key}>{label}<input type="checkbox" checked={draft[key]} onChange={event=>setValue(key,event.target.checked)}/></label>)}</details>
      <AiApprovedCostCalculator models={models} selectedModelId={draft.orderModel} exchangeRateWon={draft.exchangeRateWon} onExchangeRateChange={rate=>setValue("exchangeRateWon",rate)}/>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"><div className="min-w-0 text-sm">{notice&&<p role="status" className="text-green-700">{notice}</p>}{error&&<p role="alert" className="text-red-700">{error}</p>}{conflict&&<button className="min-h-10 text-blue-700 underline" disabled={busy} onClick={()=>void reload()} type="button">최신 설정 불러오기 (입력 초기화)</button>}{storedDirty&&!error&&<p className="text-slate-500">저장하지 않은 변경 사항이 있습니다.</p>}</div><button className="min-h-11 rounded-lg bg-blue-700 px-5 font-bold text-white disabled:opacity-50" disabled={busy} onClick={()=>void save()} type="button">{busy?"저장 중…":"모델 및 서비스 설정 저장"}</button></div>
    </fieldset>
    <AiAssistantPolicySettings/>
    <AiCostSummary exchangeRateWon={state.settings.exchangeRateWon}/>
    <section className="min-w-0 rounded-xl border border-slate-200 p-3 sm:p-4"><h2 className="font-bold">AI 모델 테스트</h2><p className="mt-2 break-all text-sm">대상: {state.settings.orderModel??"저장된 모델 없음"} · 접근: {latestLookupFailed?"최근 연결 실패 · 접근 재확인 필요":savedModel?.accessStatus==="AVAILABLE"?"확인 완료":"미확인"}</p><p className="mt-1 text-xs text-slate-600">모델 목록 확인: {state.modelCatalog.lastLookup?`${timestamp(state.modelCatalog.lastLookup.checkedAt)} · ${state.modelCatalog.lastLookup.status}`:"조회 전"} · <a href="/tdkadm/security/api" className="text-blue-700 underline">API 설정 및 모델 목록 확인</a></p>
      {!state.paidModelTestEnabled&&<p className="mt-1 text-xs text-slate-600">관리자 유료 모델 테스트가 승인되지 않았습니다.</p>}
      {!state.apiReady&&<p className="mt-1 text-xs text-amber-800">API 키 등록 및 사용 허용이 필요합니다.</p>}
      {!savedModel?.orderCallEligible&&<p className="mt-1 text-xs text-amber-800">저장된 모델, 사용 권한 및 승인 가격을 확인해 주세요.</p>}
      <label className="mt-2 block text-sm">테스트 질문<textarea className="mt-1 w-full rounded-lg border border-slate-300 p-2" rows={2} disabled={probeBusy} value={testQuestion} onChange={event=>setTestQuestion(event.target.value)}/></label>
      <button className="mt-2 min-h-11 rounded-lg border px-3 text-sm font-semibold disabled:opacity-50" type="button" disabled={!state.paidModelTestEnabled||!state.apiReady||!savedModel?.orderCallEligible||latestLookupFailed||!testQuestion.trim()||probeBusy} onClick={()=>void testSelected()}>{probeBusy?"테스트 중…":"저장된 모델 연결 테스트"}</button>
      {testAt&&<p className="mt-2 text-xs text-slate-500">이번 화면의 최근 테스트: {timestamp(testAt)}</p>}{testError&&<p role="alert" className="mt-1 text-sm text-red-700">{testError}</p>}
      {testResult&&<div className={`mt-2 rounded-lg p-3 text-sm ${testResult.state==="SUCCEEDED"?"bg-emerald-50":"bg-amber-50"}`}><p>호출 결과 {testResult.state} · {testResult.modelId??"미확인"} · 응답 모델 {testResult.responseModel??"미확인"} · 추론 {testResult.reasoningEffort??"미확인"} · {testResult.durationMs===null?"응답 시간 미확인":`${testResult.durationMs}ms`} · 가격 버전 {testResult.priceVersion??"미확인"}</p>
        <p className="mt-1 whitespace-pre-wrap break-words">질문 {testResult.question}</p><p className="mt-1 whitespace-pre-wrap break-words">답변 {testResult.answer??"없음"}</p>
        <p>입력 {testResult.usage?.input??"미확인"} · 캐시 입력 {testResult.usage?.cachedInput??"미확인"} · 출력 {testResult.usage?.output??"미확인"} · 추론 {testResult.usage?.reasoning??"미확인"} 토큰</p>{testResult.message&&<p role="status" className="mt-1">{testResult.message}</p>}</div>}
    </section>
  </section>;
}
