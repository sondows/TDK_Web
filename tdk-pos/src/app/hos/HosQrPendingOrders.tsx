"use client";
import { readJsonResponse } from "@/lib/api-response";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getHosQrOrderNetworkError, getHosQrOrderResponseError } from "@/lib/hos-qr-order-errors";
import { qrOrderPeopleLabel } from "@/lib/qr-orders-list-model";
import { qrApprovalEstimatedLineAmount } from "@/lib/qr-order-approval-edit";
import { qrOrderApprovalStatusLabel } from "@/lib/qr-order-status-label";
import { mapQrApprovalPromotionDiscounts } from "@/lib/qr-promotion-preview-model";
import { qrApprovalPromotionSignature, useQrApprovalPromotions } from "@/lib/use-qr-approval-promotions";

type PendingQrOrder = {
  qrOrderId: number;
  tableId: number;
  tableNo: string;
  sessionId: number | null;
  promotionContextSignature: string;
  roundNumber: number;
  orderedAt: string;
  visitorAdultCount: number | null;
  visitorChildCount: number | null;
  totalAmount: string;
  note: string | null;
  people: { adult: number | null; child: number | null; origin: "CONFIRMED" | "PENDING" | "UNSPECIFIED" };
  canAccept: boolean;
  blockedReason: "EXPIRED" | "SESSION_CLOSED" | "TABLE_MISMATCH" | "INVITE_REQUIRED" | "QR_INVALID" | null;
  items: Array<{
    qrOrderItemId: number;
    menuId: number;
    itemName: string;
    qty: number;
    unitPrice: string;
    totalAmount: string;
    options: Array<{ optionName: string; qty: number }>;
  }>;
};
type HosOrderDraft = { adult: number | null; child: number | null; initialAdult: number | null; initialChild: number | null;
  quantities: Record<number, number>; signature: string;
  baseline: { sessionId: number | null; visitorAdultCount: number | null; visitorChildCount: number | null; totalAmount: string;
    people: { origin: "CONFIRMED" | "PENDING" | "UNSPECIFIED"; adult: number | null; child: number | null };
    items: Array<{ qrOrderItemId: number; qty: number }> } };
const orderSignature = (order: PendingQrOrder) => JSON.stringify([order.sessionId, order.people, order.totalAmount,
  order.items.map(item => [item.qrOrderItemId, item.menuId, item.qty, item.unitPrice, item.totalAmount, item.options])]);
function buildApprovalEdit(draft: HosOrderDraft) {
  const visitorsChanged = draft.adult !== draft.initialAdult || draft.child !== draft.initialChild;
  const quantities = draft.baseline.items.map(item => ({ qrOrderItemId: item.qrOrderItemId,
    qty: draft.quantities[item.qrOrderItemId] ?? item.qty }));
  const quantitiesChanged = quantities.some(item => item.qty !== draft.baseline.items.find(original => original.qrOrderItemId === item.qrOrderItemId)?.qty);
  if (!visitorsChanged && !quantitiesChanged) return undefined;
  return { baseline: draft.baseline,
    visitors: visitorsChanged && draft.adult !== null && draft.child !== null ? { adult: draft.adult, child: draft.child } : null,
    quantities };
}

const money = (value: number | string) => `${new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 }).format(Number(value) || 0)}원`;
const orderTime = (value: string) => {
  const time = value.slice(11, 16);
  return /^\d{2}:\d{2}$/.test(time) ? time : "--:--";
};
const blockedLabel = (reason: PendingQrOrder["blockedReason"]) => reason === "EXPIRED" ? "6시간 만료 세션입니다. 주문은 보존되며 승인할 수 없습니다."
  : reason === "SESSION_CLOSED" ? "고객 세션이 종료되어 승인할 수 없습니다."
    : reason === "INVITE_REQUIRED" ? "초대 합류 전 고객 주문입니다. 초대 합류 전에는 승인할 수 없습니다."
      : reason === "QR_INVALID" ? "현재 QR 연결을 확인할 수 없어 승인할 수 없습니다."
        : reason === "TABLE_MISMATCH" ? "주문 테이블 연결을 확인할 수 없어 승인할 수 없습니다." : null;

function QrReceiptDivider() {
  return <div aria-hidden="true" className="my-2 h-[2px]" style={{
    backgroundImage: "repeating-linear-gradient(to right, #9BA8BA 0 12px, transparent 12px 18px), repeating-linear-gradient(to right, #FFFFFF 0 12px, transparent 12px 18px)",
    backgroundSize: "100% 1px, 100% 1px",
    backgroundPosition: "top, bottom",
    backgroundRepeat: "no-repeat",
    filter: "drop-shadow(0 1px 1px rgba(71, 85, 105, 0.16))",
  }} />;
}

export default function HosQrPendingOrders({ onChanged, onBlockingUiChange, onPendingCountChange }: {
  onChanged?: () => void;
  onBlockingUiChange?: (blocking: boolean) => void;
  onPendingCountChange?: (count: number) => void;
}) {
  const [orders, setOrders] = useState<PendingQrOrder[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [processingId, setProcessingId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, HosOrderDraft>>({});
  const [rejectPromptId, setRejectPromptId] = useState<number | null>(null);
  const requestSequenceRef = useRef(0);
  const loadInFlightRef = useRef(false);
  const processingIdRef = useRef<number | null>(null);
  const promotionInputs = useMemo(() => orders.filter(order => order.canAccept).map((order, index, eligibleOrders) => {
    const draft = drafts[order.qrOrderId];
    const activeDraft = draft?.signature === orderSignature(order) ? draft : null;
    const earlierOrders = order.sessionId === null ? [] : eligibleOrders.slice(0, index).filter(candidate => candidate.sessionId === order.sessionId);
    const pendingQuantities = Object.fromEntries(earlierOrders.flatMap(candidate => {
      const earlierDraft = drafts[candidate.qrOrderId];
      const activeEarlierDraft = earlierDraft?.signature === orderSignature(candidate) ? earlierDraft : null;
      return candidate.items.map(item => [item.qrOrderItemId, activeEarlierDraft?.quantities[item.qrOrderItemId] ?? item.qty]);
    }));
    return { qrOrderId: order.qrOrderId, sessionId: order.sessionId, contextSignature: order.promotionContextSignature,
      pendingQuantities,
      items: order.items.map(item => ({ qrOrderItemId: item.qrOrderItemId, menuId: item.menuId,
        qty: activeDraft?.quantities[item.qrOrderItemId] ?? item.qty, unitPrice: item.unitPrice })) };
  }), [drafts, orders]);
  const promotionPreviews = useQrApprovalPromotions(promotionInputs);
  const promotionDisplay = useMemo(() => new Map(orders.map(order => {
    const draft = drafts[order.qrOrderId];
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
  })), [drafts, orders, promotionInputs, promotionPreviews]);
  const beginEdit = (order: PendingQrOrder) => setDrafts(current => ({ ...current, [order.qrOrderId]: {
    adult: order.people.adult, child: order.people.child, initialAdult: order.people.adult, initialChild: order.people.child,
    quantities: Object.fromEntries(order.items.map(item => [item.qrOrderItemId, item.qty])), signature: orderSignature(order),
    baseline: { sessionId: order.sessionId, visitorAdultCount: order.visitorAdultCount, visitorChildCount: order.visitorChildCount,
      totalAmount: order.totalAmount, people: { origin: order.people.origin, adult: order.people.adult, child: order.people.child },
      items: order.items.map(item => ({ qrOrderItemId: item.qrOrderItemId, qty: item.qty })) },
  } }));

  const loadPendingOrders = useCallback(async () => {
    if (document.visibilityState === "hidden" || loadInFlightRef.current) return;
    loadInFlightRef.current = true;
    const requestSequence = ++requestSequenceRef.current;
    try {
      const response = await fetch("/api/pos/qr-table-orders", { cache: "no-store" });
      const result = await readJsonResponse(response, response.url, "API request").catch(() => null) as { success?: boolean; orders?: PendingQrOrder[]; message?: string } | null;
      if (response.status === 401) window.dispatchEvent(new Event("tdk-hos-session-expired"));
      if (!response.ok) throw new Error(getHosQrOrderResponseError(response.status, result?.message, "load"));
      if (!result?.success || !Array.isArray(result.orders)) throw new Error(getHosQrOrderResponseError(response.status, result?.message, "load"));
      if (requestSequence !== requestSequenceRef.current) return;
      setOrders(result.orders);
      onPendingCountChange?.(result.orders.length);
      setLoadError("");
    } catch (cause) {
      if (requestSequence === requestSequenceRef.current) setLoadError(cause instanceof TypeError
        ? getHosQrOrderNetworkError("load")
        : cause instanceof Error ? cause.message : getHosQrOrderResponseError(0, null, "load"));
    } finally {
      if (requestSequence === requestSequenceRef.current) setLoaded(true);
      loadInFlightRef.current = false;
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    const firstLoad = window.setTimeout(() => void loadPendingOrders(), 0);
    const interval = window.setInterval(() => void loadPendingOrders(), 3000);
    const onVisible = () => { if (document.visibilityState === "visible") void loadPendingOrders(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      requestSequenceRef.current += 1;
      window.clearTimeout(firstLoad);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadPendingOrders]);

  useEffect(() => {
    onBlockingUiChange?.(processingId !== null || rejectPromptId !== null);
  }, [onBlockingUiChange, processingId, rejectPromptId]);
  useEffect(() => () => onBlockingUiChange?.(false), [onBlockingUiChange]);

  const decideOrder = async (qrOrderId: number, action: "ACCEPT" | "REJECT", edit?: HosOrderDraft) => {
    if (processingIdRef.current !== null) return;
    processingIdRef.current = qrOrderId;
    setProcessingId(qrOrderId);
    setDecisionError("");
    try {
      const response = await fetch("/api/pos/qr-table-orders", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qrOrderId, action, ...(edit ? { edit: buildApprovalEdit(edit) } : {}) }),
      });
      const result = await readJsonResponse(response, response.url, "API request").catch(() => null) as { success?: boolean; message?: string } | null;
      if (response.status === 401) window.dispatchEvent(new Event("tdk-hos-session-expired"));
      if (!response.ok) throw new Error(getHosQrOrderResponseError(response.status, result?.message, "decision"));
      if (!result?.success) throw new Error(getHosQrOrderResponseError(response.status, result?.message, "decision"));
      requestSequenceRef.current += 1;
      setOrders(current => current.filter(order => order.qrOrderId !== qrOrderId));
      if (action === "REJECT" || action === "ACCEPT") setDrafts(current => { const next = { ...current }; delete next[qrOrderId]; return next; });
      onPendingCountChange?.(Math.max(0, orders.length - 1));
      setRejectPromptId(null);
      onChanged?.();
    } catch (cause) {
      setDecisionError(cause instanceof TypeError
        ? getHosQrOrderNetworkError("decision")
        : cause instanceof Error ? cause.message : getHosQrOrderResponseError(0, null, "decision"));
      void loadPendingOrders();
    } finally {
      processingIdRef.current = null;
      setProcessingId(null);
    }
  };

  return <div className="mx-auto h-full min-h-0 w-full max-w-3xl overflow-y-auto overscroll-contain px-2 pb-5" data-hos-qr-pending-orders>
    {decisionError && rejectPromptId === null && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert">{decisionError}</p>}
    {loadError && <div className="mb-2 flex items-center justify-between gap-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert">
      <span>{loadError}</span>
      <button className="shrink-0 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-bold" onClick={() => void loadPendingOrders()} type="button">다시 시도</button>
    </div>}
    {!loaded && !loadError ? <p className="grid min-h-32 place-items-center text-sm text-slate-500">QR 주문을 불러오는 중입니다.</p>
      : !loaded && loadError ? null
      : loadError ? null
      : orders.length === 0 ? <p className="grid min-h-48 place-items-center text-center text-sm font-medium text-slate-500">승인 대기 중인 QR 주문이 없습니다.</p>
        : <div>
          {orders.map((order, index) => <div key={order.qrOrderId}>
            {index > 0 && <QrReceiptDivider />}
            <article className="py-3">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <div className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap">
                  <strong className="shrink-0 text-sm font-extrabold text-slate-800">No.{order.tableNo}</strong>
                  <strong className="shrink-0 text-sm font-extrabold text-slate-800">주문</strong>
                  <time className="shrink-0 text-xs tabular-nums text-slate-500" dateTime={order.orderedAt}>({orderTime(order.orderedAt)})</time>
                  <span className="shrink-0 text-xs font-bold text-red-600">{qrOrderApprovalStatusLabel("PENDING")}</span>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button className="min-h-9 rounded-md bg-slate-200 px-2.5 text-xs font-bold text-slate-600 disabled:opacity-50" disabled={processingId !== null} onClick={() => { setDecisionError(""); setRejectPromptId(order.qrOrderId); }} type="button">거절</button>
                  <button className="min-h-9 rounded-md bg-slate-100 px-2.5 text-xs font-bold text-slate-700 disabled:opacity-50" disabled={processingId !== null} onClick={() => { if (drafts[order.qrOrderId]) setDrafts(current => { const next = { ...current }; delete next[order.qrOrderId]; return next; }); else beginEdit(order); }} type="button">{drafts[order.qrOrderId] ? "수정취소" : "수정"}</button>
                  <button className="min-h-9 rounded-md bg-blue-700 px-2.5 text-xs font-bold text-white disabled:opacity-50" disabled={processingId !== null || !order.canAccept || Boolean(drafts[order.qrOrderId] && (drafts[order.qrOrderId].signature !== orderSignature(order) || Object.values(drafts[order.qrOrderId].quantities).every(qty => qty === 0)))} onClick={() => void decideOrder(order.qrOrderId, "ACCEPT", drafts[order.qrOrderId])} type="button">{processingId === order.qrOrderId ? "처리 중…" : "승인"}</button>
                </div>
              </div>
              {(() => { const draft = drafts[order.qrOrderId]; const stale = Boolean(draft && draft.signature !== orderSignature(order)); const activeDraft = stale ? null : draft; const editPeople = (field: "adult" | "child", delta: number) => setDrafts(current => { const existing = current[order.qrOrderId]; if (!existing) return current; const value = existing[field]; if (value === null) return current; return { ...current, [order.qrOrderId]: { ...existing, [field]: Math.max(0, Math.min(99, value + delta)) } }; }); return <><div className="mt-1 text-xs text-slate-600" data-qr-people>{activeDraft ? <div className="flex gap-4"><span>성인 <button aria-label="성인 인원 감소" className="min-h-8 min-w-8" disabled={activeDraft.adult === null || activeDraft.adult <= 0} onClick={() => editPeople("adult", -1)} type="button">−</button> {activeDraft.adult ?? "미입력"} <button aria-label="성인 인원 증가" className="min-h-8 min-w-8" disabled={activeDraft.adult === null || activeDraft.adult >= 99} onClick={() => editPeople("adult", 1)} type="button">＋</button></span><span>아동 <button aria-label="아동 인원 감소" className="min-h-8 min-w-8" disabled={activeDraft.child === null || activeDraft.child <= 0} onClick={() => editPeople("child", -1)} type="button">−</button> {activeDraft.child ?? "미입력"} <button aria-label="아동 인원 증가" className="min-h-8 min-w-8" disabled={activeDraft.child === null || activeDraft.child >= 99} onClick={() => editPeople("child", 1)} type="button">＋</button></span></div> : qrOrderPeopleLabel(order.people?.adult ?? null, order.people?.child ?? null)}</div>{stale ? <p className="mt-1 text-xs font-semibold text-amber-700" role="status">주문 정보가 변경되어 편집을 취소했습니다. 다시 수정해 주세요.</p> : activeDraft && <p className="mt-1 text-xs font-semibold text-amber-700" role="status">승인 시 수정한 수량과 인원이 반영됩니다. 금액과 할인은 서버에서 다시 계산됩니다.</p>}</>; })()}
              {order.note && <p className="mt-1 text-xs leading-5 text-slate-500">{order.note}</p>}
              {blockedLabel(order.blockedReason) && <p className="mt-1 rounded-md bg-amber-50 px-2 py-1.5 text-xs font-semibold text-amber-800" role="status">{blockedLabel(order.blockedReason)}</p>}
              <div className="mt-2 space-y-1.5">
                {order.items.map((item, itemIndex) => {
                  const optionText = item.options.map(option => `${option.optionName}${option.qty > 1 ? ` × ${option.qty}` : ""}`).join(", ");
                  const display = promotionDisplay.get(order.qrOrderId)!;
                  const qty = display.activeDraft?.quantities[item.qrOrderItemId] ?? item.qty;
                  const amount = qrApprovalEstimatedLineAmount(item, qty);
                  const lineDiscounts = display.mapped.byLine.get(itemIndex) ?? [];
                  return <div className="py-1" key={item.qrOrderItemId}><div className="grid grid-cols-[minmax(0,1fr)_104px_minmax(64px,auto)] items-start gap-1.5 text-sm"><span className={`min-w-0 break-words font-medium ${qty === 0 ? "text-slate-400 line-through" : "text-slate-800"}`} title={item.itemName}>{item.itemName}{lineDiscounts.map(discount => <small className="block text-red-700" key={discount.promotionId}>{discount.name}</small>)}</span><span className="flex items-center justify-center gap-0.5 tabular-nums"><button aria-label="품목 수량 감소" className="min-h-8 min-w-8" disabled={!display.activeDraft || qty <= 0} onClick={() => setDrafts(current => { const currentDraft = current[order.qrOrderId]; if (!currentDraft) return current; return { ...current, [order.qrOrderId]: { ...currentDraft, quantities: { ...currentDraft.quantities, [item.qrOrderItemId]: Math.max(0, qty - 1) } } }; })} style={{ visibility: display.activeDraft ? "visible" : "hidden" }} tabIndex={display.activeDraft ? 0 : -1} type="button">−</button><span className="w-6 text-center">{qty}</span><button aria-label="품목 수량 증가" className="min-h-8 min-w-8" disabled={!display.activeDraft || qty >= 99} onClick={() => setDrafts(current => { const currentDraft = current[order.qrOrderId]; if (!currentDraft) return current; return { ...current, [order.qrOrderId]: { ...currentDraft, quantities: { ...currentDraft.quantities, [item.qrOrderItemId]: Math.min(99, qty + 1) } } }; })} style={{ visibility: display.activeDraft ? "visible" : "hidden" }} tabIndex={display.activeDraft ? 0 : -1} type="button">＋</button></span><strong className="shrink-0 text-right tabular-nums text-slate-800">{money(amount)}{lineDiscounts.map(discount => <small className="block text-red-700" key={discount.promotionId}>− {money(discount.amount)}</small>)}</strong></div>{optionText && <p className="break-words pl-1 text-xs text-slate-500">{optionText}</p>}</div>;
                })}
                {promotionDisplay.get(order.qrOrderId)?.mapped.unassigned.map(discount => <p className="flex justify-between text-xs text-red-700" key={discount.promotionId}><span>{discount.name}</span><span>− {money(discount.amount)}</span></p>)}
              </div>
              {promotionDisplay.get(order.qrOrderId)?.currentPreview?.status === "failed" && <p className="mt-1 text-xs font-semibold text-amber-800" data-qr-promotion-preview-error role="status">예상 행사 할인을 확인하지 못했습니다. 할인 전 금액을 표시합니다.</p>}
              {promotionDisplay.get(order.qrOrderId)?.currentPreview?.status === "loading" && <p className="mt-1 text-xs text-slate-500" role="status">예상 행사 할인 확인 중</p>}
              <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-100 px-3 py-2 text-sm">
                <span className="text-slate-500">주문금액</span>
                <span className="ml-auto flex items-center gap-2 tabular-nums">
                  {promotionDisplay.get(order.qrOrderId)?.discounts.length ? <del className="text-slate-400">{money(promotionDisplay.get(order.qrOrderId)!.subtotal)}</del> : null}
                  <strong className="font-bold text-slate-900" data-qr-approval-total>{money(promotionDisplay.get(order.qrOrderId)!.total)}</strong>
                </span>
              </div>
            </article>
          </div>)}
        </div>}
    {rejectPromptId !== null && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/45 p-4" onClick={() => { if (processingId === null) setRejectPromptId(null); }}>
      <section aria-labelledby="hos-qr-reject-title" aria-modal="true" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl" onClick={event => event.stopPropagation()} role="alertdialog">
        <h2 className="text-lg font-extrabold text-slate-900" id="hos-qr-reject-title">QR 주문을 거절할까요?</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">거절하면 고객 주문내역에 거절 상태가 표시되고 주방에는 전달되지 않습니다.{drafts[rejectPromptId] ? " 임시 수정 내용은 폐기됩니다." : ""}</p>
        {decisionError && <p className="mt-3 text-sm font-semibold text-red-600" role="alert">{decisionError}</p>}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button className="min-h-11 rounded-lg bg-slate-100 font-bold disabled:opacity-50" disabled={processingId !== null} onClick={() => setRejectPromptId(null)} type="button">취소</button>
          <button className="min-h-11 rounded-lg bg-red-600 font-bold text-white disabled:opacity-50" disabled={processingId !== null} onClick={() => void decideOrder(rejectPromptId, "REJECT")} type="button">{processingId === rejectPromptId ? "처리 중…" : "주문 거절"}</button>
        </div>
      </section>
    </div>}
  </div>;
}
