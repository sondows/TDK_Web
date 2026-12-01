"use client";

import { useRef, useState } from "react";
import { ApiResponseError, parseJsonResponse } from "@/lib/api-response";
import CustomerSelectDialog from "./CustomerSelectDialog";

export type PartyCustomer = {
  groupId: number;
  sessionIds: number[];
  customerId: number | null;
  customerName: string | null;
};

export default function PartyCustomerControl({ groupId, sessionId, party, disabled, className, onSaved, onOpenChange }: {
  groupId: number;
  sessionId: number;
  party?: PartyCustomer;
  disabled?: boolean;
  className: string;
  onSaved?: () => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const [editing, setEditing] = useState<PartyCustomer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const url = `/api/table-sessions/party-groups/${groupId}`;
  const title = (value: PartyCustomer) => value.customerId === null ? "일행 고객 지정" : "일행 고객 변경";

  async function open() {
    if (inFlight.current) return;
    setError("");
    inFlight.current = true;
    setBusy(true);
    onOpenChange?.(true);
    try {
      const current = party ?? (await parseJsonResponse<{ party: PartyCustomer }>(
        await fetch(url, { cache: "no-store" }), url, "일행 고객 조회",
      )).party;
      if (!current.sessionIds.includes(sessionId)) throw new Error("선택한 테이블이 일행에서 제외되었습니다.");
      setEditing(current);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "일행 고객을 조회하지 못했습니다.");
      onOpenChange?.(false);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function save(customerId: number | null) {
    if (!editing || inFlight.current) return;
    setError("");
    inFlight.current = true;
    setBusy(true);
    try {
      const response = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionIds: editing.sessionIds, expectedCustomerId: editing.customerId, customerId }) });
      await parseJsonResponse(response, url, "일행 고객 저장", "PATCH");
      setEditing(null);
      onSaved?.();
      onOpenChange?.(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "일행 고객을 저장하지 못했습니다.");
      if (reason instanceof ApiResponseError && reason.status === 409) {
        setEditing(null);
        onSaved?.();
        onOpenChange?.(false);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <>
    <button className={className} disabled={disabled || busy} onClick={() => void open()} type="button">
      {party ? title(party) : "일행 고객 관리"}
    </button>
    {!editing && error && <span className="ml-2 text-sm font-semibold" role="alert">{error}</span>}
    {editing && <CustomerSelectDialog allCustomers busy={busy} title={title(editing)}
      selected={editing.customerId === null ? null : { customerId: editing.customerId, name: editing.customerName ?? "" }}
      onSelect={customer => { if (customer) void save(customer.customerId); }}
      onClose={() => { if (!inFlight.current) { setEditing(null); setError(""); onOpenChange?.(false); } }}
      actionRow={<>
        {error && <p className="mr-auto text-sm font-bold text-red-700" role="alert">{error}</p>}
        {busy && <p className="mr-auto text-sm" role="status">저장 중...</p>}
        {editing.customerId !== null && <button className="min-h-10 rounded-lg border border-slate-300 px-3 font-semibold text-slate-800"
          disabled={busy} onClick={() => void save(null)} type="button">일행 고객 해제</button>}
      </>}
    />}
  </>;
}
