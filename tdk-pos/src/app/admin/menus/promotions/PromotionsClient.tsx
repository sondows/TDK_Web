"use client";

import { useState } from "react";
import { readJsonResponse } from "@/lib/api-response";
import type { PromotionRecord } from "@/lib/promotion-admin";
import type { PromotionRule } from "@/lib/promotion-engine";

type Menu = { id:number; name:string; price:number; active:boolean };
type Form = { id:number|null; revision:number; name:string; menuId:string; kind:PromotionRule["kind"]; enabled:boolean;
  startsAt:string; endsAt:string; buyQuantity:string; rewardQuantity:string; value:string };
type Result = { gross:number; discount:number; finalAmount:number };
const empty:Form={id:null,revision:1,name:"",menuId:"",kind:"N_PLUS_M",enabled:false,startsAt:"",endsAt:"",
  buyQuantity:"2",rewardQuantity:"1",value:""};
const types: Record<PromotionRule["kind"], string> = {
  N_PLUS_M: "N+M 수량 할인", AMOUNT: "정액 할인", PERCENT: "정률 할인", FIXED_PRICE: "행사가 지정",
};
const statusLabels: Record<PromotionRecord["status"], string> = {
  DISABLED: "사용 중지", SCHEDULED: "시작 예정", ENDED: "종료", ACTIVE: "진행 중",
  MENU_INACTIVE: "메뉴 사용 중지", PRICE_CHANGED: "변경된 정상가 확인 필요",
};
const inputClass="min-h-10 w-full rounded border border-slate-300 bg-white px-3";
const buttonClass="min-h-10 rounded border border-slate-300 bg-white px-4 font-semibold text-slate-700 disabled:opacity-50";
const number=(v:string)=>v===""?null:Number(v);
const toKst=(v:string)=>v ? `${v.length===16?v+":00":v}+09:00` : null;
const errorMessage = (e:unknown) => e instanceof Error ? e.message : "요청을 처리하지 못했습니다.";

function periodLabel({ startsAt, endsAt }: PromotionRecord) {
  const start = startsAt?.slice(0, 19).replace("T", " ");
  const end = endsAt?.slice(0, 19).replace("T", " ");
  if (start && end) return `${start} ~ ${end}`;
  if (start) return `${start}부터`;
  if (end) return `${end}까지`;
  return "상시";
}

export default function PromotionsClient({ initialPromotions, menus }: { initialPromotions: PromotionRecord[]; menus: Menu[] }) {
 const [items,setItems]=useState(initialPromotions);
 const [form,setForm]=useState<Form|null>(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [quantity,setQuantity]=useState("3");
 const [preview,setPreview]=useState<{ result: Result; status: PromotionRecord["status"] } | null>(null);
 const selected=menus.find(menu=>String(menu.id)===form?.menuId);
 const update=(patch:Partial<Form>)=>{setForm(current=>current?{...current,...patch}:null);setPreview(null);};
 const payload=()=> {
  if(!form) return null;
  return {name:form.name,menuId:number(form.menuId),kind:form.kind,enabled:form.enabled,
   startsAt:toKst(form.startsAt),endsAt:toKst(form.endsAt),buyQuantity:number(form.buyQuantity),
   rewardQuantity:number(form.rewardQuantity),value:number(form.value),revision:form.revision};
 };
 const save = async (id: number | null, data: unknown, message: string) => {
  setBusy(true);
  setError("");
  setNotice("");
  try {
   const response = await fetch(id ? `/api/admin/promotions/${id}` : "/api/admin/promotions", {
    method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
   });
   const body = await readJsonResponse(response, response.url, "행사 저장") as {
    success?: boolean; message?: string; promotion: PromotionRecord;
   };
   if (!response.ok || !body.success) throw new Error(body.message || "저장하지 못했습니다.");
   setItems(current => current.some(item => item.id === body.promotion.id)
    ? current.map(item => item.id === body.promotion.id ? body.promotion : item)
    : [body.promotion, ...current]);
   setForm(null);
   setNotice(message);
  } catch (e) {
   setError(errorMessage(e));
  } finally {
   setBusy(false);
  }
 };
 const previewOrder=async()=>{
  setBusy(true);setError("");
  try{
   const response=await fetch("/api/admin/promotions/preview",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({promotion:payload(),quantity:number(quantity)})});
   const body=await readJsonResponse(response,response.url,"행사 미리보기") as {
    success?:boolean; message?:string; result:Result; status:PromotionRecord["status"];
   };
   if(!response.ok||!body.success)throw new Error(body.message||"미리보기를 계산하지 못했습니다.");
   setPreview({ result: body.result, status: body.status });
  }catch(e){setError(errorMessage(e));}finally{setBusy(false);}
 };
 const edit=(item:PromotionRecord)=>{
  setError("");setNotice("");setPreview(null);
  setForm({id:item.id,revision:item.revision,name:item.name,menuId:String(item.menuId),kind:item.kind,enabled:item.enabled,
   startsAt:item.startsAt?.slice(0,19)??"",endsAt:item.endsAt?.slice(0,19)??"",
   buyQuantity:String(item.buyQuantity??2),rewardQuantity:String(item.rewardQuantity??1),value:item.value==null?"":String(item.value)});
 };
 return <div className="p-5 text-slate-800">
  <div className="mb-5 flex items-center justify-between gap-3"><h1 className="text-2xl font-bold">행사 관리</h1>
   <button className={buttonClass} disabled={busy} onClick={()=>{setForm({...empty});setPreview(null);setError("");setNotice("");}} type="button">행사 등록</button></div>
  {error && <p role="alert" className="mb-3 text-red-700">{error}</p>}
  {notice && <p role="status" className="mb-3 text-blue-700">{notice}</p>}
  <div className="overflow-x-auto rounded border border-slate-200 bg-white"><table className="w-full min-w-[850px] text-sm">
   <thead className="bg-slate-100 text-left"><tr>{["행사 이름","유형","메뉴","조건","기간","사용","상태",""].map(label=><th className="p-3" key={label}>{label}</th>)}</tr></thead>
   <tbody>{items.map(item=><tr key={item.id} className="border-t border-slate-200">
    <td className="p-3">{item.name}</td><td className="p-3">{types[item.kind]}</td><td className="p-3">{item.menuName}</td>
    <td className="p-3">{item.kind==="N_PLUS_M"?`${item.buyQuantity}+${item.rewardQuantity}`:item.kind==="PERCENT"?`${item.value}%`:`${item.value?.toLocaleString()}원`}</td>
    <td className="p-3">{periodLabel(item)}</td>
    <td className="p-3">{item.enabled?"ON":"OFF"}</td><td className="p-3">{statusLabels[item.status]}</td>
    <td className="p-3"><div className="flex gap-2">
     <button className={buttonClass} disabled={busy} onClick={()=>edit(item)} type="button">수정</button>
     <button className={buttonClass} disabled={busy || form !== null}
      onClick={()=>void save(item.id, { enabled: !item.enabled, revision: item.revision },
       item.enabled ? "행사를 중지했습니다." : "행사를 재개했습니다.")} type="button">{item.enabled ? "중지" : "재개"}</button>
    </div></td>
   </tr>)}</tbody></table>
   {items.length===0 && <p className="p-4">등록된 행사가 없습니다.</p>}
  </div>
  {form && <section className="mt-5 rounded border border-slate-300 bg-white p-5" aria-label="행사 설정">
   <h2 className="mb-4 text-lg font-bold">{form.id?"행사 수정":"행사 등록"}</h2>
   <fieldset className="grid gap-4 sm:grid-cols-2" disabled={busy}>
    <label>행사 이름<input className={inputClass} value={form.name} maxLength={150} onChange={e=>update({name:e.target.value})}/></label>
    <label>유형<select className={inputClass} value={form.kind} onChange={e=>update({kind:e.target.value as Form["kind"]})}>{Object.entries(types).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label>적용 메뉴<select className={inputClass} value={form.menuId} onChange={e=>update({menuId:e.target.value})}>
     <option value="">메뉴 선택</option>{menus.map(menu=><option key={menu.id} value={menu.id} disabled={!menu.active}>{menu.name} · {menu.price.toLocaleString()}원{menu.active?"":" (사용 중지)"}</option>)}</select></label>
    <label className="flex items-center gap-3 pt-6"><input type="checkbox" checked={form.enabled} onChange={e=>update({enabled:e.target.checked})}/> 행사 사용</label>
    {form.kind==="N_PLUS_M"?<><label>구매 수량 N<input className={inputClass} type="number" min="1" value={form.buyQuantity} onChange={e=>update({buyQuantity:e.target.value})}/></label>
     <label>할인 수량 M<input className={inputClass} type="number" min="1" value={form.rewardQuantity} onChange={e=>update({rewardQuantity:e.target.value})}/></label></>:
     <label>{form.kind==="PERCENT"?"할인율 (%)":form.kind==="AMOUNT"?"개당 할인 금액 (원)":"행사가 (원)"}<input className={inputClass} type="number" min="0" value={form.value} onChange={e=>update({value:e.target.value})}/></label>}
    <label>시작일시<input className={inputClass} type="datetime-local" step="1" value={form.startsAt} onChange={e=>update({startsAt:e.target.value})}/></label>
    <label>종료일시<input className={inputClass} type="datetime-local" step="1" value={form.endsAt} onChange={e=>update({endsAt:e.target.value})}/></label>
   </fieldset>
   <p className="mt-3 text-sm text-slate-600">기간은 한국 시간 기준입니다. 시작과 종료를 비우면 상시 적용됩니다. 시작 시각부터 적용되며 종료 시각에 끝납니다. 메뉴 정상가격 변경 시 할인 조건을 다시 확인해 주세요.</p>
   {selected && <p className="mt-2 text-sm">현재 정상가격 {selected.price.toLocaleString()}원</p>}
   <div className="mt-4 flex flex-wrap items-end gap-2"><label>미리보기 수량<input className={inputClass} type="number" min="1" max="10000" disabled={busy} value={quantity} onChange={e=>{setQuantity(e.target.value);setPreview(null);}}/></label>
    <button className={buttonClass} disabled={busy} onClick={()=>void previewOrder()} type="button">계산</button></div>
   {preview && <p role="status" className="mt-2">행사 적용 시 정상 {preview.result.gross.toLocaleString()}원 · 할인 {preview.result.discount.toLocaleString()}원 · 예상 {preview.result.finalAmount.toLocaleString()}원 · 현재 {statusLabels[preview.status]}</p>}
   <div className="mt-5 flex gap-2"><button className="min-h-10 rounded bg-slate-700 px-5 font-semibold text-white disabled:opacity-50" disabled={busy} onClick={()=>void save(form.id, payload(), "행사를 저장했습니다.")} type="button">저장</button>
    <button className={buttonClass} disabled={busy} onClick={()=>setForm(null)} type="button">닫기</button></div>
  </section>}
 </div>;
}
