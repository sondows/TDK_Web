"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { parseJsonResponse } from "@/lib/api-response";
import { sendPrintDocument } from "@/lib/device-printer";
import { formatMoney } from "@/lib/format-money";
import { pendingCartReceiptRows, pendingCartTotal, type PendingCartItem } from "@/lib/pos-pending-cart";
import { formatPosTime, getPosDayRange } from "@/lib/pos-time";
import { buildPosStatementPrintDocument, POS_STATEMENT_LABEL } from "@/lib/print-document";
import { printReceipt } from "@/lib/receipt-print";
import type { SaleListItem } from "@/lib/sales-types";
import OrderSummaryColumnHeader from "./OrderSummaryColumnHeader";
import PendingCartRows, { type PendingCartActions } from "./PendingCartRows";
import PosSubHeader from "./PosSubHeader";

export type ReceiptDraft = {
  id: string;
  createdAt: Date;
  items: PendingCartItem[];
  paymentMethod: "CASH" | "CARD";
  status: "EDITING" | "PRINTING";
};

const primaryButton = "pos-modal-action min-h-12 rounded-xl bg-[#2563EB] px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-40";
const secondaryButton = "pos-modal-action min-h-12 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40";

function ReceiptDialog({ title, onClose, busy, children }: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);

  return <dialog ref={dialog} aria-labelledby="pos-receipt-dialog-title"
    className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-[740px] overflow-y-auto rounded-2xl bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <PosSubHeader title={title} titleId="pos-receipt-dialog-title" onBack={onClose} disabled={busy} />
    {children}
  </dialog>;
}

export function ReceiptReview({ draft, onClose, onPrinted, allowCardReprint = true }: {
  draft: ReceiptDraft;
  onClose: () => void;
  onPrinted: () => void;
  allowCardReprint?: boolean;
}) {
  const [kind, setKind] = useState<"statement" | "card">("statement");
  const [date, setDate] = useState(() => getPosDayRange().date);
  const [sales, setSales] = useState<SaleListItem[] | null>(null);
  const [checkoutId, setCheckoutId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [printState, setPrintState] = useState<"ready" | "sending" | "sent">("ready");
  const sending = useRef(false);
  const items = pendingCartReceiptRows(draft.items);
  const totalAmount = pendingCartTotal(draft.items);
  const createdAt = `${getPosDayRange(draft.createdAt).date} ${formatPosTime(draft.createdAt)}`;
  const busy = printState === "sending";
  const sent = printState === "sent";
  const selectedSale = sales?.find(sale => sale.checkoutId === checkoutId);

  const findCardSales = async () => {
    setLoading(true);
    setSales(null);
    setCheckoutId(null);
    setError("");
    try {
      const path = `/api/sales?date=${encodeURIComponent(date)}&approvedCardOnly=true`;
      const response = await fetch(path, { cache: "no-store" });
      const result = await parseJsonResponse<{ success?: boolean; sales?: SaleListItem[]; message?: string }>(response, path, "Card sales");
      if (!response.ok || !result.success || !result.sales) throw new Error(result.message ?? "카드 승인 거래를 불러오지 못했습니다.");
      setSales(result.sales);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "카드 승인 거래를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const print = async () => {
    if (sending.current || (kind === "statement" ? !items.length : !selectedSale)) return;
    sending.current = true;
    setPrintState("sending");
    setError("");
    try {
      if (kind === "card" && selectedSale) {
        await printReceipt({ checkoutId: selectedSale.checkoutId, cardReprint: true });
      } else {
        const path = "/api/pos-settings/receipt-print-header";
        const response = await fetch(path, { cache: "no-store" });
        type Header = Pick<Parameters<typeof buildPosStatementPrintDocument>[0], "storeInfo" | "receiptLogo">;
        const result = await parseJsonResponse<Partial<Header> & { success?: boolean; message?: string }>(response, path, "Receipt header");
        if (!response.ok || !result.success || !result.storeInfo)
          throw new Error(result.message ?? "영수증 인쇄 정보를 불러오지 못했습니다.");
        await sendPrintDocument(buildPosStatementPrintDocument({
          storeInfo: result.storeInfo, receiptLogo: result.receiptLogo ?? null, createdAt,
          paymentMethod: draft.paymentMethod, items, totalAmount,
        }));
      }
      setPrintState("sent");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "인쇄 요청에 실패했습니다.");
      setPrintState("ready");
    } finally {
      sending.current = false;
    }
  };

  return <ReceiptDialog title="출력 확인" onClose={onClose} busy={busy}>
    <div className="space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-600">작성 일시 <time dateTime={draft.createdAt.toISOString()}>{createdAt}</time></p>
        <p className="font-extrabold">작성 합계 {formatMoney(totalAmount)}</p>
      </div>
      {items.length > 0 ? <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200">
        <table className="w-full table-fixed text-sm">
          <thead className="sticky top-0 bg-slate-100 text-slate-600">
            <tr><th className="w-1/2 p-2 text-left" scope="col">메뉴명</th><th className="p-2 text-right" scope="col">단가</th><th className="p-2 text-right" scope="col">수량</th><th className="p-2 text-right" scope="col">금액</th></tr>
          </thead>
          <tbody>{items.map((item, index) => <tr className="border-t border-slate-100" key={index}>
            <td className="break-words p-2">{item.name}{item.detail && <span className="block text-xs text-slate-500">{item.detail}</span>}</td>
            <td className="p-2 text-right">{formatMoney(item.unitPrice)}</td><td className="p-2 text-right">{item.qty}</td>
            <td className="p-2 text-right font-bold">{formatMoney(item.amount)}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p className="text-sm text-slate-500">작성 품목이 없습니다.</p>}

      <fieldset className="grid gap-2 rounded-xl border border-slate-200 px-4 pb-3 pt-1" disabled={busy || sent || loading}>
        <legend className="px-1 text-sm font-bold">출력 문서</legend>
        <label className="flex min-h-9 items-center gap-2"><input name="pos-receipt-kind" type="radio" checked={kind === "statement"} disabled={!items.length} onChange={() => { setKind("statement"); setError(""); }} />{POS_STATEMENT_LABEL}</label>
        {allowCardReprint && <label className="flex min-h-9 items-center gap-2"><input name="pos-receipt-kind" type="radio" checked={kind === "card"} onChange={() => { setKind("card"); setError(""); }} />실제 카드 결제 영수증 재출력</label>}
        {allowCardReprint && kind === "card" && <>
          <div className="flex items-end gap-2">
            <label className="grid gap-1 text-sm font-semibold">거래 일자<input className="min-h-12 rounded-lg border border-slate-300 px-3" type="date" value={date}
              onChange={event => { setDate(event.target.value); setSales(null); setCheckoutId(null); setError(""); }} /></label>
            <button className={secondaryButton} disabled={!date} onClick={() => void findCardSales()} type="button">{loading ? "조회 중…" : "조회"}</button>
          </div>
          {sales?.length === 0 && <p className="text-sm text-slate-600" role="status">선택한 날짜에 재출력할 수 있는 카드 승인 거래가 없습니다.</p>}
          {Boolean(sales?.length) && <ul aria-label="카드 승인 거래" className="max-h-40 space-y-1 overflow-y-auto">
            {sales?.map(sale => <li key={sale.checkoutId}><label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-2 text-sm">
              <input name="pos-approved-sale" type="radio" checked={checkoutId === sale.checkoutId} onChange={() => { setCheckoutId(sale.checkoutId); setError(""); }} />
              <span className="flex-1">{formatPosTime(sale.occurredAt)} · {sale.tableLabel} · {sale.menuSummary} · #{sale.checkoutId}</span>
              <b>{formatMoney(sale.totalAmount)}</b>
            </label></li>)}
          </ul>}
          {selectedSale && <p className="text-sm font-semibold text-slate-700">원거래 #{selectedSale.checkoutId}의 품목과 결제 내역을 출력합니다.</p>}
        </>}
      </fieldset>

      {error && <p className="break-words rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
      {sent && <p className="rounded-lg bg-blue-50 p-3 text-sm font-semibold text-blue-800" role="status">프린터에 전송했습니다. 출력물을 확인한 뒤 출력 완료를 눌러 주세요.</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button className={secondaryButton} disabled={busy} onClick={onClose} type="button">작성으로 돌아가기</button>
        {sent
          ? <button className={primaryButton} onClick={onPrinted} type="button">출력 완료</button>
          : <button className={primaryButton} disabled={busy || loading || (kind === "statement" ? !items.length : !selectedSale)} onClick={() => void print()} type="button">{busy ? "전송 중…" : "출력"}</button>}
      </div>
    </div>
  </ReceiptDialog>;
}

export default function ReceiptDraftPanel({ draft, reviewOpen, setReviewOpen, discard, quantityOpen, onPaymentMethodChange, onClose, onPrinted, onCancelDiscard, onConfirmDiscard, adjustCartItem, adjustCartComponent }: PendingCartActions & {
  draft: ReceiptDraft;
  reviewOpen: boolean;
  setReviewOpen: (open: boolean) => void;
  discard: "new" | "close" | null;
  quantityOpen: boolean;
  onPaymentMethodChange: (method: "CASH" | "CARD") => void;
  onClose: () => void;
  onPrinted: () => void;
  onCancelDiscard: () => void;
  onConfirmDiscard: () => void;
}) {
  const createdAt = `${getPosDayRange(draft.createdAt).date} ${formatPosTime(draft.createdAt)}`;
  const hasItems = draft.items.length > 0;
  useEffect(() => {
    if (!hasItems) return;
    const confirmExit = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", confirmExit);
    return () => window.removeEventListener("beforeunload", confirmExit);
  }, [hasItems]);

  return <section inert={quantityOpen} className="flex min-h-0 flex-1 flex-col rounded-2xl bg-white shadow-sm">
    <PosSubHeader title="영수증출력" onBack={onClose} className="rounded-t-2xl" />
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-3">
      <p className="pos-display-copy mb-3 text-sm text-slate-600">작성 일시 <time dateTime={draft.createdAt.toISOString()}>{createdAt}</time></p>
      <OrderSummaryColumnHeader />
      <div className="pos-order-items-scroll min-h-0 flex-1 overflow-y-auto py-3">
        {draft.items.length ? <PendingCartRows cart={draft.items} adjustCartItem={adjustCartItem} adjustCartComponent={adjustCartComponent} />
          : <p className="py-6 text-center text-sm text-slate-400">작성 품목이 없습니다.</p>}
      </div>
      <div className="flex items-center justify-between border-t border-slate-200 py-3 font-bold"><span>합계금액</span><strong className="pos-display-copy text-lg">{formatMoney(pendingCartTotal(draft.items))}</strong></div>
      <fieldset className="mb-3 grid grid-cols-2 gap-2" disabled={reviewOpen || quantityOpen || discard !== null}>
        <legend className="mb-1 text-sm font-bold text-slate-600">문서에 표시할 결제수단</legend>
        <button aria-pressed={draft.paymentMethod === "CASH"} className={draft.paymentMethod === "CASH" ? primaryButton : secondaryButton} onClick={() => onPaymentMethodChange("CASH")} type="button">현금</button>
        <button aria-pressed={draft.paymentMethod === "CARD"} className={draft.paymentMethod === "CARD" ? primaryButton : secondaryButton} onClick={() => onPaymentMethodChange("CARD")} type="button">카드</button>
      </fieldset>
      <button className={primaryButton} onClick={() => setReviewOpen(true)} type="button">결제</button>
    </div>
    {reviewOpen && <ReceiptReview draft={draft} onClose={() => setReviewOpen(false)} onPrinted={onPrinted} />}
    {discard && <ReceiptDialog title={discard === "new" ? "새 작성 확인" : "작성 취소 확인"} onClose={onCancelDiscard}>
      <div className="space-y-5 p-5">
        <p>작성 중인 품목을 삭제하시겠습니까?</p>
        <div className="flex justify-end gap-2">
          <button className={secondaryButton} onClick={onCancelDiscard} type="button">계속 작성</button>
          <button className={primaryButton} onClick={onConfirmDiscard} type="button">{discard === "new" ? "새로 작성" : "작성 취소"}</button>
        </div>
      </div>
    </ReceiptDialog>}
  </section>;
}
