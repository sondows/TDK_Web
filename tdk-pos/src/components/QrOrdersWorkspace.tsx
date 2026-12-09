"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { qrOrderIssuedTimeLabel, qrOrderPeopleLabel, sortQrOrderTables, type QrOrderTableListItem } from "@/lib/qr-orders-list-model";
import { sortQrOrdersNewestFirst } from "@/lib/qr-order-history-model";
import { qrOrderApprovalTarget } from "@/lib/qr-order-approval-navigation";
import { parseJsonResponse } from "@/lib/api-response";
import { qrApprovalEstimatedLineAmount } from "@/lib/qr-order-approval-edit";
import { qrOrderApprovalStatusLabel } from "@/lib/qr-order-status-label";
import { mapQrApprovalPromotionDiscounts } from "@/lib/qr-promotion-preview-model";
import { qrApprovalPromotionSignature, useQrApprovalPromotions } from "@/lib/use-qr-approval-promotions";

type OrderHistory = { qrOrderId: number; status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED"; sessionId: number | null; totalAmount: string; visitorAdultCount: number | null; visitorChildCount: number | null;
  orderedAt: string; note: string | null; items: Array<{ qrOrderItemId: number; menuId: number; itemName: string; qty: number;
    unitPrice: string; totalAmount: string; note: string | null; options: Array<{ optionName: string; qty: number; totalAmount: string }> }> };
type OrderHistoryState = { key: string; data: { orders: OrderHistory[]; orderCount: number; totalAmount: number } | null; error: string };
type OrderDraft = { adult: number | null; child: number | null; initialAdult: number | null; initialChild: number | null;
  quantities: Record<number, number>; signature: string; baseline: { sessionId: number | null; visitorAdultCount: number | null; visitorChildCount: number | null;
    totalAmount: string; people: { origin: "CONFIRMED" | "PENDING" | "UNSPECIFIED"; adult: number | null; child: number | null };
    items: Array<{ qrOrderItemId: number; qty: number }> } };
type PendingPromotionOrder = { qrOrderId: number; tableId: number; sessionId: number | null; promotionContextSignature: string;
  totalAmount: string; canAccept: boolean; items: Array<{ qrOrderItemId: number; menuId: number; qty: number; unitPrice: string }> };

const money = (amount: number | string) => `${new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 }).format(Number(amount) || 0)}원`;
const statusLabel: Record<OrderHistory["status"], string> = { PENDING: qrOrderApprovalStatusLabel("PENDING"), ACCEPTED: qrOrderApprovalStatusLabel("ACCEPTED"), REJECTED: qrOrderApprovalStatusLabel("REJECTED"), CANCELLED: "취소" };
const timeLabel = (time: string) => time.slice(11, 16);
function buildApprovalEdit(draft: OrderDraft) {
  const visitorsChanged = draft.adult !== draft.initialAdult || draft.child !== draft.initialChild;
  const quantities = draft.baseline.items.map(item => ({ qrOrderItemId: item.qrOrderItemId,
    qty: draft.quantities[item.qrOrderItemId] ?? item.qty }));
  const quantitiesChanged = quantities.some(item => item.qty !== draft.baseline.items.find(original => original.qrOrderItemId === item.qrOrderItemId)?.qty);
  if (!visitorsChanged && !quantitiesChanged) return undefined;
  return { baseline: draft.baseline,
    visitors: visitorsChanged && draft.adult !== null && draft.child !== null ? { adult: draft.adult, child: draft.child } : null,
    quantities };
}
const orderSignature = (order: OrderHistory) => JSON.stringify([order.sessionId, order.totalAmount,
  order.visitorAdultCount, order.visitorChildCount, order.items.map(item => [item.qrOrderItemId, item.menuId,
    item.qty, item.unitPrice, item.totalAmount, item.options])]);

export default function QrOrdersWorkspace({ tables, onChanged, selectionRequest = null, onSelectionChanged, onAccepted, onBlockingUiChange }: {
  tables: QrOrderTableListItem[]; onChanged?: () => void; selectionRequest?: { tableId: number; requestId: number } | null;
  onSelectionChanged?: () => void; onAccepted?: (tableId: number) => void; onBlockingUiChange?: (blocking: boolean) => void;
}) {
  const sortedTables = useMemo(() => sortQrOrderTables(tables), [tables]);
  const [selection, setSelection] = useState<{ tableId: number; issuedAt: string } | null>(null);
  const requestedTable = selectionRequest ? sortedTables.find(table => table.tableId === selectionRequest.tableId) ?? null : null;
  const selectedTable = requestedTable ?? sortedTables.find(table => table.tableId === selection?.tableId && table.issuedAt === selection.issuedAt) ?? null;
  const selectedKey = selectedTable ? `${selectedTable.tableId}:${selectedTable.issuedAt}` : "";
  const selectedTableId = selectedTable?.tableId ?? null;
  const selectedTableIssuedAt = selectedTable?.issuedAt ?? null;
  const [historyState, setHistoryState] = useState<OrderHistoryState | null>(null);
  const [historyRefreshVersion, setHistoryRefreshVersion] = useState(0);
  const [pendingPromotionOrders, setPendingPromotionOrders] = useState<PendingPromotionOrder[] | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const busyOrderIdRef = useRef<number | null>(null);
  const [rejectPromptId, setRejectPromptId] = useState<number | null>(null);
  const [decisionError, setDecisionError] = useState("");
  const [orderDrafts, setOrderDrafts] = useState<Record<number, OrderDraft>>({});
  const [tokenCancelOpen, setTokenCancelOpen] = useState(false);
  const [tokenCancelBusy, setTokenCancelBusy] = useState(false);
  const [tokenCancelError, setTokenCancelError] = useState("");
  const [tokenNotice, setTokenNotice] = useState<{ key: string; message: string } | null>(null);
  const currentHistory = historyState?.key === selectedKey ? historyState.data : null;
  const orderedHistory = currentHistory ? sortQrOrdersNewestFirst(currentHistory.orders) : [];
  const latestPendingOrderId = orderedHistory.find(order => order.status === "PENDING")?.qrOrderId ?? null;

  const beginEdit = (order: OrderHistory) => {
    const confirmed = selectedTable?.peopleOrigin === "CONFIRMED";
    const adult = confirmed ? selectedTable.adultCount : order.visitorAdultCount ?? selectedTable?.adultCount ?? null;
    const child = confirmed ? selectedTable.babyCount : order.visitorChildCount ?? selectedTable?.babyCount ?? null;
    setOrderDrafts(current => ({ ...current, [order.qrOrderId]: {
      adult, child, initialAdult: adult, initialChild: child,
      quantities: Object.fromEntries(order.items.map(item => [item.qrOrderItemId, item.qty])),
      signature: orderSignature(order),
      baseline: { sessionId: order.sessionId, visitorAdultCount: order.visitorAdultCount, visitorChildCount: order.visitorChildCount,
        totalAmount: order.totalAmount, people: { origin: confirmed ? "CONFIRMED" : selectedTable?.peopleOrigin ?? "PENDING", adult, child },
        items: order.items.map(item => ({ qrOrderItemId: item.qrOrderItemId, qty: item.qty })) },
    } }));
  };

  const promotionInputs = useMemo(() => (pendingPromotionOrders ?? []).filter(order => order.canAccept).map((order, index, eligibleOrders) => {
    const historyOrder = currentHistory?.orders.find(candidate => candidate.qrOrderId === order.qrOrderId);
    const draft = historyOrder ? orderDrafts[order.qrOrderId] : undefined;
    const activeDraft = historyOrder && draft?.signature === orderSignature(historyOrder) ? draft : null;
    const earlierOrders = order.sessionId === null ? [] : eligibleOrders.slice(0, index).filter(candidate => candidate.sessionId === order.sessionId);
    const pendingQuantities = Object.fromEntries(earlierOrders.flatMap(candidate => {
      const earlierHistory = currentHistory?.orders.find(row => row.qrOrderId === candidate.qrOrderId);
      const earlierDraft = earlierHistory ? orderDrafts[candidate.qrOrderId] : undefined;
      const activeEarlierDraft = earlierHistory && earlierDraft?.signature === orderSignature(earlierHistory) ? earlierDraft : null;
      return candidate.items.map(item => [item.qrOrderItemId, activeEarlierDraft?.quantities[item.qrOrderItemId] ?? item.qty]);
    }));
    return { qrOrderId: order.qrOrderId, sessionId: order.sessionId, contextSignature: order.promotionContextSignature,
      pendingQuantities,
      items: order.items.map(item => ({ qrOrderItemId: item.qrOrderItemId, menuId: item.menuId,
        qty: activeDraft?.quantities[item.qrOrderItemId] ?? item.qty, unitPrice: item.unitPrice })) };
  }), [currentHistory, orderDrafts, pendingPromotionOrders]);
  const promotionPreviews = useQrApprovalPromotions(promotionInputs);
  const promotionDisplay = useMemo(() => new Map((currentHistory?.orders ?? []).map(order => {
    const draft = orderDrafts[order.qrOrderId];
    const activeDraft = draft?.signature === orderSignature(order) ? draft : null;
    const input = promotionInputs.find(candidate => candidate.qrOrderId === order.qrOrderId);
    const preview = promotionPreviews.get(order.qrOrderId);
    const signature = input ? qrApprovalPromotionSignature(input) : null;
    const currentPreview = signature && preview?.signature === signature ? preview : null;
    const discounts = currentPreview?.status === "ready" ? currentPreview.lines : [];
    const subtotal = activeDraft ? order.items.reduce((sum, item) => sum + qrApprovalEstimatedLineAmount(item,
      activeDraft.quantities[item.qrOrderItemId] ?? item.qty), 0) : Number(order.totalAmount);
    return [order.qrOrderId, { activeDraft, currentPreview, discounts, subtotal,
      total: Math.max(0, subtotal - discounts.reduce((sum, line) => sum + line.additionalDiscount, 0)),
      mapped: mapQrApprovalPromotionDiscounts(order.items.map(item => ({ menuId: item.menuId, unitPrice: Number(item.unitPrice) })), discounts) }];
  })), [currentHistory, orderDrafts, promotionInputs, promotionPreviews]);
  const pendingOrderTotals = useMemo(() => {
    if (pendingPromotionOrders === null) return null;
    const totals = new Map<number, number>();
    for (const order of pendingPromotionOrders) {
      const input = promotionInputs.find(candidate => candidate.qrOrderId === order.qrOrderId);
      const preview = promotionPreviews.get(order.qrOrderId);
      const signature = input ? qrApprovalPromotionSignature(input) : null;
      const historyOrder = currentHistory?.orders.find(candidate => candidate.qrOrderId === order.qrOrderId);
      const draft = historyOrder ? orderDrafts[order.qrOrderId] : undefined;
      const activeDraft = historyOrder && draft?.signature === orderSignature(historyOrder) ? draft : null;
      const discount = signature && preview?.signature === signature && preview.status === "ready"
        ? preview.lines.reduce((sum, line) => sum + line.additionalDiscount, 0) : 0;
      const subtotal = activeDraft && historyOrder ? historyOrder.items.reduce((sum, item) => sum + qrApprovalEstimatedLineAmount(item,
        activeDraft.quantities[item.qrOrderItemId] ?? item.qty), 0) : Number(order.totalAmount);
      const amount = Math.max(0, subtotal - discount);
      totals.set(order.tableId, (totals.get(order.tableId) ?? 0) + amount);
    }
    return totals;
  }, [currentHistory, orderDrafts, pendingPromotionOrders, promotionInputs, promotionPreviews]);

  useEffect(() => {
    onBlockingUiChange?.(busyOrderId !== null || rejectPromptId !== null || tokenCancelOpen || tokenCancelBusy);
  }, [busyOrderId, onBlockingUiChange, rejectPromptId, tokenCancelBusy, tokenCancelOpen]);

  useEffect(() => () => onBlockingUiChange?.(false), [onBlockingUiChange]);

  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await fetch("/api/pos/qr-table-orders", { cache: "no-store", signal: controller.signal });
        const result = await parseJsonResponse<{ success?: boolean; orders?: PendingPromotionOrder[] }>(
          response, "/api/pos/qr-table-orders", "QR pending orders", "GET");
        if (!response.ok || !result.success || !Array.isArray(result.orders)) throw new Error("QR 주문금액 조회 실패");
        if (!controller.signal.aborted) setPendingPromotionOrders(result.orders);
      } catch {
        if (!controller.signal.aborted) setPendingPromotionOrders(null);
      } finally {
        inFlight = false;
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 3000);
    return () => { window.clearInterval(timer); controller.abort(); };
  }, [historyRefreshVersion]);

  useEffect(() => {
    if (selectedTableId === null || selectedTableIssuedAt === null) return;
    const controller = new AbortController();
    const key = `${selectedTableId}:${selectedTableIssuedAt}`;
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await fetch(`/api/qr/staff-order-history?tableId=${encodeURIComponent(selectedTableId)}`, {
          cache: "no-store", signal: controller.signal,
        });
        const result = await parseJsonResponse<{ success?: boolean; orders?: OrderHistory[]; orderCount?: number; totalAmount?: number; message?: string }>(
          response, `/api/qr/staff-order-history?tableId=${encodeURIComponent(selectedTableId)}`, "QR order history lookup", "GET",
        );
        if (!response.ok || !result.success || !Array.isArray(result.orders)) throw new Error(result.message || "QR 주문내역을 불러오지 못했습니다.");
        if (!controller.signal.aborted) setHistoryState({ key, data: {
          orders: result.orders, orderCount: Number(result.orderCount ?? result.orders.length), totalAmount: Number(result.totalAmount ?? 0),
        }, error: "" });
      } catch (cause) {
        if (!controller.signal.aborted) setHistoryState({ key, data: null,
          error: cause instanceof Error ? cause.message : "QR 주문내역을 불러오지 못했습니다." });
      } finally {
        inFlight = false;
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 3000);
    return () => { window.clearInterval(timer); controller.abort(); };
  }, [historyRefreshVersion, selectedTableId, selectedTableIssuedAt]);

  const decideOrder = async (qrOrderId: number, action: "ACCEPT" | "REJECT", edit?: OrderDraft) => {
    if (busyOrderIdRef.current !== null) return;
    busyOrderIdRef.current = qrOrderId;
    setBusyOrderId(qrOrderId);
    setDecisionError("");
    try {
      const response = await fetch("/api/pos/qr-table-orders", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qrOrderId, action, ...(edit ? { edit: buildApprovalEdit(edit) } : {}) }) });
      const result = await parseJsonResponse<{ success?: boolean; message?: string }>(response, "/api/pos/qr-table-orders", "QR order processing", "PATCH");
      if (!response.ok || !result.success) throw new Error(result.message || "QR 주문을 처리하지 못했습니다.");
      setOrderDrafts(current => { const next = { ...current }; delete next[qrOrderId]; return next; });
      setRejectPromptId(null);
      const approvedTableId = qrOrderApprovalTarget(action, response.ok && result.success === true, selectedTable?.tableId);
      if (approvedTableId !== null && onAccepted) onAccepted(approvedTableId);
      else onChanged?.();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "QR 주문을 처리하지 못했습니다.";
      setDecisionError(message);
      if (message.includes("주문 또는 방문 인원이 수정 중 변경")) setOrderDrafts(current => { const next = { ...current }; delete next[qrOrderId]; return next; });
      onChanged?.();
    } finally {
      setHistoryRefreshVersion(version => version + 1);
      busyOrderIdRef.current = null;
      setBusyOrderId(null);
    }
  };

  const hideRejectedOrder = async (qrOrderId: number) => {
    if (!window.confirm("거절된 QR 주문을 목록에서 삭제하시겠습니까?")) return;
    setBusyOrderId(qrOrderId);
    setDecisionError("");
    try {
      const response = await fetch("/api/qr/staff-order-history", { method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qrOrderId }) });
      const result = await parseJsonResponse<{ success?: boolean; message?: string }>(response, "/api/qr/staff-order-history", "Hide rejected QR order", "DELETE");
      if (!response.ok || !result.success) throw new Error(result.message || "거절된 QR 주문을 목록에서 숨기지 못했습니다.");
      onChanged?.();
    } catch (cause) {
      setDecisionError(cause instanceof Error ? cause.message : "거절된 QR 주문을 목록에서 숨기지 못했습니다.");
      onChanged?.();
    } finally {
      setHistoryRefreshVersion(version => version + 1);
      setBusyOrderId(null);
    }
  };

  const cancelTableToken = async () => {
    if (!selectedTable) return;
    setTokenCancelBusy(true);
    setTokenCancelError("");
    try {
      const response = await fetch("/api/qr/staff-table-token", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tableId: selectedTable.tableId }) });
      const result = await parseJsonResponse<{ success?: boolean; fixedStickerPreserved?: boolean; message?: string }>(
        response, "/api/qr/staff-table-token", "QR token cancellation", "POST",
      );
      if (!response.ok || !result.success) throw new Error(result.message || "QR 토큰을 취소하지 못했습니다.");
      setTokenCancelOpen(false);
      setTokenNotice({ key: selectedKey, message: "QR 토큰을 취소했습니다. 고정 QR 스티커는 계속 사용할 수 있습니다." });
      onChanged?.();
    } catch (cause) {
      setTokenCancelError(cause instanceof Error ? cause.message : "QR 토큰을 취소하지 못했습니다.");
      setHistoryRefreshVersion(version => version + 1);
      onChanged?.();
    } finally {
      setTokenCancelBusy(false);
    }
  };

  return <div className="grid h-full min-h-0 w-full grid-cols-3 gap-3 px-4 pb-4" data-qr-orders-workspace>
    <section aria-label="QR 주문 테이블 목록" className="col-span-1 min-h-0 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2">
      {sortedTables.length > 0 ? <div className="flex flex-col gap-2">
        {sortedTables.map(table => <button aria-pressed={selectedTable?.tableId === table.tableId}
          className={`min-h-[66px] rounded-lg border px-3 py-2 text-left transition-colors ${selectedTable?.tableId === table.tableId ? "border-blue-500 bg-blue-50 ring-1 ring-blue-300" : "border-slate-200 bg-white hover:border-blue-300"}`}
          key={table.tableId} onClick={() => { setSelection({ tableId: table.tableId, issuedAt: table.issuedAt }); onSelectionChanged?.(); setDecisionError(""); setTokenNotice(null); }} type="button">
          <span className="flex min-w-0 items-center justify-between gap-1 text-sm font-extrabold text-slate-800">
            <span className="flex min-w-0 items-baseline gap-1"><span className="truncate">{table.tableNo} T</span><time className="shrink-0 tabular-nums text-xs font-semibold text-slate-500" dateTime={table.issuedAt}>({qrOrderIssuedTimeLabel(table.issuedAt)})</time></span>
            <span className="shrink-0 whitespace-nowrap text-right tabular-nums"><strong>{table.hasPendingQrOrder && (pendingOrderTotals === null || !pendingOrderTotals.has(table.tableId)) ? "…" : new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 }).format(table.hasPendingQrOrder ? pendingOrderTotals?.get(table.tableId) ?? 0 : 0)}</strong><span className="text-xs font-semibold">({table.adultCount == null || table.babyCount == null ? "미입력" : `${table.adultCount + table.babyCount}명`})</span></span>
          </span>
          <span className="mt-1 flex min-w-0 items-center justify-between gap-2 text-xs font-bold">
            <span className={`shrink-0 ${table.hasPendingQrOrder ? "text-red-600" : "text-[#1769D2]"}`}>{table.hasPendingQrOrder ? "QR 주문대기" : "토큰발급"}</span>
          </span>
        </button>)}
      </div> : <p className="grid min-h-24 place-items-center text-center text-sm text-slate-500">유효한 QR 토큰이 없습니다.</p>}
    </section>
    <section aria-label="선택 테이블 정보" className="col-span-2 min-h-0 overflow-y-auto rounded-xl border border-slate-200 bg-white p-5">
      {selectedTable ? <div>
        <div aria-label="QR 토큰 정보" className="flex min-h-10 items-center gap-3 overflow-x-auto border-b border-slate-100 pb-3 text-sm whitespace-nowrap">
          <strong className={`shrink-0 rounded-md px-2 py-1 ${selectedTable.hasActiveQrToken ? "bg-blue-50 text-[#1769D2]" : "bg-amber-50 text-amber-700"}`}>{selectedTable.hasActiveQrToken ? "QR 토큰 발행" : "QR 토큰 만료"}</strong>
          <time className="shrink-0 tabular-nums text-slate-600" dateTime={selectedTable.issuedAt}>{qrOrderIssuedTimeLabel(selectedTable.issuedAt)}</time>
          <span className="shrink-0 text-slate-500">도우미 상태 확인 불가</span>
          <button className="ml-auto min-h-9 shrink-0 rounded-md border border-red-200 px-3 font-bold text-red-700 hover:bg-red-50" onClick={() => { setTokenCancelError(""); setTokenCancelOpen(true); }} type="button">토큰취소</button>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <h2 className="text-lg font-extrabold text-slate-900">주문내역</h2>
          <div className="flex shrink-0 items-center gap-4 text-sm"><span>{currentHistory?.orderCount ?? (historyState?.key === selectedKey && historyState.error ? 0 : "…")}건</span><strong>{currentHistory ? money(currentHistory.totalAmount) : "…"}</strong></div>
        </div>
        {decisionError && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert">{decisionError}</p>}
        <div className="mt-3 space-y-3">
          {historyState?.key === selectedKey && historyState.error ? <p className="py-8 text-center text-sm font-semibold text-red-600" role="alert">{historyState.error}</p>
            : !currentHistory ? <p className="py-8 text-center text-sm text-slate-500">주문내역을 불러오는 중입니다.</p>
              : orderedHistory.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">아직 QR 주문이 없습니다.</p>
              : orderedHistory.map(order => {
                const display = promotionDisplay.get(order.qrOrderId);
                const activeDraft = display?.activeDraft ?? null;
                return <article className={`rounded-xl border bg-white ${order.qrOrderId === latestPendingOrderId ? "border-red-300 ring-2 ring-red-100" : "border-slate-200"}`} key={order.qrOrderId}>
                  <div className="flex min-h-11 items-center justify-between gap-2 rounded-t-xl bg-slate-50 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2"><strong className="shrink-0">주문</strong><time className="shrink-0 text-sm tabular-nums text-slate-600" dateTime={order.orderedAt}>({timeLabel(order.orderedAt)})</time>{order.qrOrderId === latestPendingOrderId && <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-extrabold text-red-700">{qrOrderApprovalStatusLabel("PENDING")}</span>}</div>
                    {order.status === "PENDING" ? <div className="flex shrink-0 gap-2"><button className="min-h-8 rounded-md bg-slate-200 px-3 text-xs font-bold text-slate-600 disabled:opacity-60" disabled={busyOrderId !== null} onClick={() => setRejectPromptId(order.qrOrderId)} type="button">거절</button><button className="min-h-8 rounded-md bg-slate-100 px-3 text-xs font-bold text-slate-700 disabled:opacity-60" disabled={busyOrderId !== null} onClick={() => { if (activeDraft) setOrderDrafts(current => { const next = { ...current }; delete next[order.qrOrderId]; return next; }); else beginEdit(order); }} type="button">{activeDraft ? "수정취소" : "수정"}</button><button className="min-h-8 rounded-md bg-blue-700 px-3 text-xs font-bold text-white disabled:opacity-60" disabled={busyOrderId !== null || Boolean(activeDraft && Object.values(activeDraft.quantities).every(qty => qty === 0))} onClick={() => void decideOrder(order.qrOrderId, "ACCEPT", activeDraft ?? undefined)} type="button">{busyOrderId === order.qrOrderId ? "처리 중…" : "승인"}</button></div>
                      : <div className="flex shrink-0 items-center gap-2"><strong className={`text-sm ${order.status === "ACCEPTED" ? "text-blue-700" : order.status === "REJECTED" ? "text-red-600" : "text-slate-500"}`}>{statusLabel[order.status]}</strong>{order.status === "REJECTED" && <button className="min-h-8 rounded-md border border-slate-300 px-3 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50" disabled={busyOrderId !== null} onClick={() => void hideRejectedOrder(order.qrOrderId)} type="button">{busyOrderId === order.qrOrderId ? "처리 중..." : "삭제"}</button>}</div>}
                  </div>
                  {order.status === "PENDING" && (() => {
                    const confirmed = selectedTable.peopleOrigin === "CONFIRMED";
                    const adult = activeDraft ? activeDraft.adult : confirmed ? selectedTable.adultCount : order.visitorAdultCount ?? selectedTable.adultCount;
                    const child = activeDraft ? activeDraft.child : confirmed ? selectedTable.babyCount : order.visitorChildCount ?? selectedTable.babyCount;
                    const editCount = (field: "adult" | "child", delta: number, value: number | null) => {
                      if (value === null || !activeDraft) return;
                      setOrderDrafts(current => {
                        const existing = current[order.qrOrderId];
                        if (!existing) return current;
                        return { ...current, [order.qrOrderId]: { ...existing, [field]: Math.max(0, Math.min(99, value + delta)) } };
                      });
                    };
                    return <div className="px-3 pt-2 text-xs text-slate-600" data-qr-people>{activeDraft ? <div className="flex gap-4">
                      <span>성인 <button disabled={adult === null || adult <= 0} onClick={() => editCount("adult", -1, adult)} type="button">−</button> {adult ?? "미입력"} <button disabled={adult === null || adult >= 99} onClick={() => editCount("adult", 1, adult)} type="button">＋</button></span>
                      <span>아동 <button disabled={child === null || child <= 0} onClick={() => editCount("child", -1, child)} type="button">−</button> {child ?? "미입력"} <button disabled={child === null || child >= 99} onClick={() => editCount("child", 1, child)} type="button">＋</button></span>
                    </div> : qrOrderPeopleLabel(adult, child)}</div>;
                  })()}
                  {activeDraft && <p className="px-3 pt-1 text-xs font-semibold text-amber-700" role="status">승인 시 수정한 수량과 인원이 반영됩니다. 금액과 할인은 서버에서 다시 계산됩니다.</p>}
                  {order.note && <p className="px-3 pt-2 text-xs leading-5 text-slate-500">{order.note}</p>}
                  <div className="divide-y divide-slate-100 px-3">
                    {order.items.map((item, itemIndex) => { const qty = activeDraft?.quantities[item.qrOrderItemId] ?? item.qty; const amount = qrApprovalEstimatedLineAmount(item, qty); const discounts = display?.mapped.byLine.get(itemIndex) ?? []; return <div className="py-2" key={item.qrOrderItemId}>
                      <div className="grid grid-cols-[minmax(0,1fr)_96px_minmax(72px,auto)] items-start gap-2 text-sm"><span className={`min-w-0 break-words font-medium ${qty === 0 ? "text-slate-400 line-through" : ""}`}>{item.itemName}{discounts.map(discount => <small className="block text-red-700" key={discount.promotionId}>{discount.name}</small>)}</span><span className="flex items-center justify-center gap-1 tabular-nums"><button aria-label="수량 감소" className="h-6 w-6" disabled={!activeDraft || qty <= 0} onClick={() => setOrderDrafts(current => ({ ...current, [order.qrOrderId]: { ...activeDraft!, quantities: { ...activeDraft!.quantities, [item.qrOrderItemId]: Math.max(0, qty - 1) } } }))} style={{ visibility: activeDraft ? "visible" : "hidden" }} tabIndex={activeDraft ? 0 : -1} type="button">−</button><span className="w-6 text-center">{qty}</span><button aria-label="수량 증가" className="h-6 w-6" disabled={!activeDraft || qty >= 99} onClick={() => setOrderDrafts(current => ({ ...current, [order.qrOrderId]: { ...activeDraft!, quantities: { ...activeDraft!.quantities, [item.qrOrderItemId]: Math.min(99, qty + 1) } } }))} style={{ visibility: activeDraft ? "visible" : "hidden" }} tabIndex={activeDraft ? 0 : -1} type="button">＋</button></span><strong className="shrink-0 text-right tabular-nums">{money(amount)}{discounts.map(discount => <small className="block text-red-700" key={discount.promotionId}>− {money(discount.amount)}</small>)}</strong></div>
                      {item.options.length > 0 && <ul className="mt-1 space-y-0.5 pl-2 text-xs text-slate-500">{item.options.map((option, optionIndex) => <li className="flex justify-between gap-2" key={`${item.qrOrderItemId}:${optionIndex}`}><span>{option.optionName}{option.qty > 1 ? ` × ${option.qty}` : ""}</span>{!activeDraft && <span className="shrink-0">{money(option.totalAmount)}</span>}</li>)}</ul>}
                      {item.note && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-500">{item.note}</p>}
                    </div>; })}
                    {display?.mapped.unassigned.map(discount => <p className="flex justify-between py-1 text-xs text-red-700" key={discount.promotionId}><span>{discount.name}</span><span>− {money(discount.amount)}</span></p>)}
                  </div>
                  {display?.currentPreview?.status === "failed" && <p className="px-3 pt-1 text-xs font-semibold text-amber-800" data-qr-promotion-preview-error role="status">예상 행사 할인을 확인하지 못했습니다. 할인 전 금액을 표시합니다.</p>}
                  {display?.currentPreview?.status === "loading" && <p className="px-3 pt-1 text-xs text-slate-500" role="status">예상 행사 할인 확인 중</p>}
                  <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-3 py-2 text-sm"><span className="text-slate-500">주문금액</span><span className="ml-auto flex items-center gap-2 tabular-nums">{display?.discounts.length ? <del className="text-slate-400">{money(display.subtotal)}</del> : null}<strong className="font-bold text-slate-900" data-qr-approval-total>{money(display?.total ?? order.totalAmount)}</strong></span></div>
                </article>;
              })}
        </div>
      </div> : tokenNotice ? <p className="grid h-full min-h-32 place-items-center px-6 text-center text-sm font-semibold text-slate-600" role="status">{tokenNotice.message}</p>
        : <p className="grid h-full min-h-32 place-items-center text-sm text-slate-500">왼쪽 목록에서 테이블을 선택하세요.</p>}
    </section>
    {rejectPromptId !== null && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/45 p-4" onClick={() => setRejectPromptId(null)}>
      <section aria-labelledby="qr-reject-title" aria-modal="true" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl" onClick={event => event.stopPropagation()} role="alertdialog">
        <h2 className="text-lg font-extrabold text-slate-900" id="qr-reject-title">QR 주문을 거절할까요?</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">거절하면 고객 주문내역에 거절 상태가 표시되고, 주방에는 전달되지 않습니다.{orderDrafts[rejectPromptId] ? " 임시 수정 내용은 폐기됩니다." : ""}</p>
        {decisionError && <p className="mt-3 text-sm font-semibold text-red-600" role="alert">{decisionError}</p>}
        <div className="mt-5 grid grid-cols-2 gap-2"><button className="min-h-11 rounded-lg bg-slate-100 font-bold" disabled={busyOrderId !== null} onClick={() => setRejectPromptId(null)} type="button">취소</button><button className="min-h-11 rounded-lg bg-red-600 font-bold text-white disabled:opacity-50" disabled={busyOrderId !== null} onClick={() => void decideOrder(rejectPromptId, "REJECT")} type="button">주문 거절</button></div>
      </section>
    </div>}
    {tokenCancelOpen && selectedTable && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/45 p-4" onClick={() => { if (!tokenCancelBusy) setTokenCancelOpen(false); }}>
      <section aria-labelledby="qr-token-cancel-title" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" onClick={event => event.stopPropagation()} role="alertdialog">
        <h2 className="text-lg font-extrabold text-slate-900" id="qr-token-cancel-title">테이블 {selectedTable.tableNo} QR 토큰을 취소할까요?</h2><p className="mt-2 text-sm leading-6 text-slate-600">활성 QR 토큰과 초대 링크를 취소합니다. 테이블에 부착된 고정 QR 스티커와 주문 기록은 유지됩니다.</p>
        {tokenCancelError && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert">{tokenCancelError}</p>}
        <div className="mt-5 grid grid-cols-2 gap-2"><button className="min-h-11 rounded-lg bg-slate-100 font-bold" disabled={tokenCancelBusy} onClick={() => setTokenCancelOpen(false)} type="button">돌아가기</button><button className="min-h-11 rounded-lg bg-red-600 font-bold text-white disabled:opacity-50" disabled={tokenCancelBusy} onClick={() => void cancelTableToken()} type="button">{tokenCancelBusy ? "취소 중…" : "토큰취소"}</button></div>
      </section>
    </div>}
  </div>;
}
