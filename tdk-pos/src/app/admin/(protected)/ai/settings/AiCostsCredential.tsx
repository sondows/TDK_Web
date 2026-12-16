"use client";
import { useEffect, useRef, useState } from "react";
type State = { configured:boolean; projectId:string|null; revision:number };
export default function AiCostsCredential({ onChanged }: { onChanged:()=>void }) {
  const [state,setState] = useState<State|null>(null), [projectId,setProjectId] = useState(""), [key,setKey] = useState(""), [message,setMessage] = useState(""), [busy,setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => { const controller = new AbortController();
    void fetch("/api/admin/ai/costs/credential",{ cache:"no-store",signal:controller.signal }).then(async response => { if (!response.ok) throw Error(); const value=await response.json(); if (!value.success) throw Error(); setState(value); setProjectId(value.projectId ?? ""); }).catch(() => { if (!controller.signal.aborted) setMessage("인증정보 상태를 불러오지 못했습니다."); });
    return () => controller.abort(); },[]);
  async function save(remove:boolean) {
    if (!state || lock.current) return;
    lock.current=true; setBusy(true); setMessage("");
    try { const response = await fetch("/api/admin/ai/costs/credential",{ method:"PUT", headers:{"Content-Type":"application/json"},body:JSON.stringify({ key:remove?"":key, projectId:remove?"":projectId, revision:state.revision, remove }) });
      const value=await response.json(); if (!response.ok || !value.success) throw Error(value.message || "저장하지 못했습니다.");
      setState(value); setKey(""); setProjectId(value.projectId ?? ""); setMessage(remove ? "삭제했습니다." : "저장했습니다."); onChanged();
    } catch (error) { setMessage(error instanceof Error ? error.message : "저장하지 못했습니다."); } finally { lock.current=false; setBusy(false); }
  }
  return <div className="mt-3 space-y-2 text-sm"><p>비용 조회용 관리자 키: {state ? state.configured ? "등록됨" : "미설정" : "확인 중"}</p>
    <label className="block">프로젝트 ID<input className="mt-1 w-full rounded border p-2" value={projectId} onChange={event=>setProjectId(event.target.value)} autoComplete="off" /></label>
    <label className="block">관리자 API 키<input className="mt-1 w-full rounded border p-2" type="password" value={key} onChange={event=>setKey(event.target.value)} autoComplete="new-password" /></label>
    <button className="mr-2 rounded border px-3 py-2" disabled={!state || busy || !key} onClick={()=>void save(false)} type="button">키 등록·변경</button><button className="rounded border px-3 py-2" disabled={!state?.configured || busy} onClick={()=>void save(true)} type="button">키 삭제</button>
    <p className="text-xs text-slate-500">생성용 키와 별도입니다. 실제 비용 조회는 승인 전까지 차단됩니다.</p>{message && <p role="status">{message}</p>}
  </div>;
}
