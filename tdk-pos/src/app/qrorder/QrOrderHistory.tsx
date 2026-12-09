"use client";
import { readJsonResponse } from "@/lib/api-response";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import QRCode from "qrcode";
import QrStoreTitle from "@/app/qr/QrStoreTitle";
import QrTitleCarousel from "@/app/qr/QrTitleCarousel";
import { buildUnifiedQrOrderRounds } from "@/lib/qr-unified-order-rounds";
import { getQrOrderPanelGeometry, nextQrOrderPanelSnap, qrPanelBackdropMinHeight, qrPanelDocumentScrollTop, type QrPanelSnapIndex } from "@/lib/qr-order-panel-geometry";
import { getQrCookingProgress, type QrCookingProgress } from "@/lib/qr-cooking-progress";
import type { QrPublicTitleSettings } from "@/lib/qr-title-model";
import type { QrPublicNotice } from "@/lib/qr-notice-model";
import QrBottomNavigation, { QR_BOTTOM_NAV_HEIGHT } from "./QrBottomNavigation";
import { mapQrPromotionDiscounts, type QrPromotionDiscount } from "@/lib/qr-promotion-preview-model";
import { mapConfirmedPromotions, type QrConfirmedPromotion } from "@/lib/qr-confirmed-promotion-display";
import { qrOrderApprovalStatusLabel } from "@/lib/qr-order-status-label";
import { qrOrderOptionDisplayLabel, qrRequestPeopleLabel } from "@/lib/qr-order-history-model";
import { qrOrderSummaryPanelIsOpen, qrOrderSummaryPanelTranslate, qrOrderSummaryPeopleLabel } from "@/lib/qr-order-summary-panel-model";

type OrderItem = {
  qrOrderId: number;
  qrOrderItemId: number;
  menuId: number;
  itemName: string;
  qty: number;
  unitPrice: string;
  totalAmount: string;
  options: Array<{ optionName: string; qty: number; totalAmount: string }>;
  kdsKind: string;
  stage: "WAITING" | "COOKING" | "DONE" | null;
  kdsStartedAtMs: number | null;
  kdsCompletedAtMs: number | null;
  postCookTimerEligible: boolean;
  postCookTimerMinutes: number | null;
  postCookTimerStartedAtMs: number | null;
  showCookingProgress: boolean;
};
type QrRequestItem = Pick<OrderItem, "qrOrderId" | "qrOrderItemId" | "menuId" | "unitPrice" | "itemName" | "qty" | "totalAmount" | "options">;
type QrOrder = {
  qrOrderId: number;
  status: string;
  totalAmount: string;
  orderedAt: string;
  acceptedOrderId: number | null;
  acceptedAt: string | null;
  note: string | null;
};
type QrOwnRequest = QrOrder & { visitorAdultCount: number | null; visitorChildCount: number | null };
type PosOrder = { orderId: number; acceptedQrOrderId: number | null; status: string; totalAmount: string; effectiveTotalAmount: string; orderedAt: string };
type PosOrderItem = { orderId: number; orderItemId: number; parentOrderItemId: number | null; menuId: number; itemType: "NORMAL" | "COMPONENT" | "SERVICE";
  status: string; itemName: string; qty: number; originalQty: number; effectiveQty: number; cancelledQty: number; unitPrice: string; totalAmount: string;
  effectiveTotalAmount: string; kdsKind: string; stage: "WAITING" | "COOKING" | "DONE" | null; postCookTimerEligible: boolean;
  postCookTimerMinutes: number | null; postCookTimerStartedAtMs: number | null; showCookingProgress: boolean;
  options: Array<{ modifierOptionId: number | null; optionName: string; qty: number; unitPrice: string; independentQty: boolean }> };
type ConfirmedSummaryItem = { menuId: string; itemName: string; qty: number; totalAmount: number; optionLabel: string; itemType: string; orderItemIds: number[];
  components: Array<{ itemName: string; qty: number; totalAmount: number }> };
type Payload = {
  success?: boolean;
  code?: string;
  accessState?: "PAYMENT_COMPLETED";
  tableNo?: string;
  totalPersonCount?: number | null;
  confirmedPeople?: { adult: number; child: number } | null;
  serverNow?: number;
  canViewOrders?: boolean;
  canViewCurrentVisitOrders?: boolean;
  needsJoin?: boolean;
  orders?: QrOrder[];
  items?: OrderItem[];
  ownRequests?: QrOwnRequest[];
  ownRequestItems?: QrRequestItem[];
  pendingPromotions?: Record<number, QrPromotionDiscount[]>;
  confirmedPromotions?: QrConfirmedPromotion[];
  posOrders?: PosOrder[];
  posItems?: PosOrderItem[];
  confirmedSummary?: { items: ConfirmedSummaryItem[]; grossAmount: number; discountAmount: number; prepaidAmount: number; totalAmount: number; receivableAmount: number };
  message?: string;
};
type Invite = { url: string; qrData: string; expiresAt: string };
type PanelSnapIndex = QrPanelSnapIndex;
type PanelDrag = { pointerId: number; startY: number; startScrollTop: number; startSnapIndex: QrPanelSnapIndex; startedAt: number; moved: boolean };
const emptyOrders: QrOrder[] = [];
const emptyOwnRequests: QrOwnRequest[] = [];
const emptyItems: OrderItem[] = [];
const emptyPosOrders: PosOrder[] = [];
const emptyPosItems: PosOrderItem[] = [];
const won = (amount: string | number) => `${new Intl.NumberFormat("ko-KR").format(Math.round(Number(amount) || 0))}원`;
const amountNumber = (amount: number) => new Intl.NumberFormat("ko-KR").format(Math.round(amount));
const dateTime = (value: string) => new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
const orderTime = (value: string) => new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}).format(new Date(value));
function readOrderPanelGeometry(hasHero: boolean, titleHeight: number) {
  const hero = document.querySelector<HTMLElement>("[data-qr-fixed-hero]");
  const navigation = document.querySelector<HTMLElement>("[data-qr-bottom-nav]");
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
  const bottomReserved = navigation?.getBoundingClientRect().height ?? 72;
  return { ...getQrOrderPanelGeometry({
    viewportHeight,
    heroHeight: hasHero ? hero?.getBoundingClientRect().height ?? window.innerWidth * 0.75 : null,
    titleHeight,
    bottomReserved,
  }), viewportHeight, bottomReserved };
}
function QrCookingProgressLine({ progress, kdsKind }: { progress: QrCookingProgress; kdsKind: string }) {
  const isPot = kdsKind === "POT";
  const steps: Array<{ step: number; label: string; span?: number }> = isPot
    ? [{ step: 1, label: "조리대기" }, { step: 2, label: "조리중" }, { step: 3, label: "주방완료" }, { step: 4, label: "찌개끓이기" }, { step: 5, label: "조리완료" }]
    : [{ step: 1, label: "조리대기" }, { step: 2, label: "조리중" }, { step: 3, label: "조리완료", span: 3 }];
  const visibleCurrentStep = isPot ? progress.currentStep : Math.min(progress.currentStep, 3);
  const currentLabel = isPot && progress.currentStep === 4
    ? `찌개끓이기 ${progress.timerElapsedSegments * 10}%`
    : steps.find(item => item.step === visibleCurrentStep)?.label ?? "";
  return <div aria-label={`조리 진행 상태: ${currentLabel}`} className="mt-2 grid min-w-0 gap-x-[2px]" role="status" style={{ gridTemplateColumns: "17fr 17fr 17fr 29fr 20fr" }}>
    {steps.map(({ step, label, span }) => {
      const current = step === visibleCurrentStep;
      const past = step < visibleCurrentStep;
      const isWaiting = step === 1;
      const isBoil = step === 4;
      const colorClass = current ? "text-blue-700" : isWaiting && !past ? "text-slate-300" : past ? "text-slate-500" : "text-slate-300";
      return <div className={`min-w-0 overflow-visible text-center ${span === 3 ? "col-span-3" : ""}`} key={step}>
        {isBoil && progress.timerSegments > 0 ? <div aria-label={`찌개끓이기 ${progress.timerElapsedSegments}/10단계`} className="grid h-[3px] overflow-hidden rounded-full" style={{ gridTemplateColumns: "repeat(10, minmax(0, 1fr))" }}>
          {Array.from({ length: 10 }, (_, segment) => <span className={segment < progress.timerElapsedSegments ? "bg-red-500" : "bg-slate-200"} key={segment} />)}
        </div> : <span aria-hidden="true" className={`block h-[3px] rounded-full ${current ? "bg-blue-600" : isWaiting && !past ? "bg-slate-100" : past ? "bg-slate-400" : "bg-slate-200"}`} />}
        <span aria-current={current ? "step" : undefined}
          className={`mt-1 block whitespace-nowrap leading-tight transition-[font-size] duration-150 ease-out motion-reduce:transition-none ${current ? "text-[12px] font-semibold" : "text-[8px]"} ${colorClass}`}>{isBoil && current ? currentLabel : label}</span>
      </div>;
    })}
  </div>;
}

function QrReceiptDivider() {
  return <div aria-hidden="true" className="my-2 h-[2px]" style={{
    marginLeft: "calc(50% - 50vw)",
    width: "100vw",
    backgroundImage: "repeating-linear-gradient(to right, #9BA8BA 0 12px, transparent 12px 18px), repeating-linear-gradient(to right, #FFFFFF 0 12px, transparent 12px 18px)",
    backgroundSize: "100% 1px, 100% 1px",
    backgroundPosition: "top, bottom",
    backgroundRepeat: "no-repeat",
  }} />;
}

function QrSummaryDivider() {
  return <div aria-hidden="true" className="relative left-1/2 z-[2] my-3 h-px w-screen -translate-x-1/2 bg-[#D0D8E2]" style={{
    boxShadow: "0 3px 3px rgba(0, 0, 0, 0.2)",
  }} />;
}

type SummaryPanelDrag = { pointerId: number; startY: number; startTranslate: number; maxTranslate: number; currentTranslate: number; startScrollTop: number; source: "header" | "body"; moved: boolean };
type SummaryPanelTouchDrag = { startY: number; startScrollTop: number; maxTranslate: number; currentTranslate: number; scrollsList: boolean; draggingPanel: boolean; moved: boolean };
function QrOrderSummaryPanel({ amount, peopleLabel, children, footer }: { amount: string; peopleLabel: string; children: ReactNode; footer: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [dragTranslate, setDragTranslate] = useState<number | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const panelBodyRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<SummaryPanelDrag | null>(null);
  const touchDragRef = useRef<SummaryPanelTouchDrag | null>(null);
  const suppressClickRef = useRef(false);
  const peekHeight = 68;

  const startDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    const height = panelRef.current?.getBoundingClientRect().height ?? window.innerHeight * 0.76;
    const maxTranslate = Math.max(0, height - peekHeight);
    const startTranslate = open ? 0 : maxTranslate;
    dragRef.current = { pointerId: event.pointerId, startY: event.clientY, startTranslate, maxTranslate, currentTranslate: startTranslate, startScrollTop: 0, source: "header", moved: false };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Pointer capture is optional on older browsers. */ }
  };
  const startBodyDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.pointerType !== "mouse" || event.button !== 0 || !open) return;
    const body = bodyRef.current;
    if (!body) return;
    const height = panelRef.current?.getBoundingClientRect().height ?? window.innerHeight * 0.76;
    const maxTranslate = Math.max(0, height - peekHeight);
    const scrollsList = body.contains(event.target as Node);
    dragRef.current = { pointerId: event.pointerId, startY: event.clientY, startTranslate: 0, maxTranslate, currentTranslate: 0,
      startScrollTop: scrollsList ? body.scrollTop : 0, source: "body", moved: false };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Pointer capture is optional on older browsers. */ }
  };
  const moveDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(delta) < 4) return;
    drag.moved = true;
    if (drag.source === "body") {
      const body = bodyRef.current;
      if (body) body.scrollTop = Math.max(0, drag.startScrollTop - delta);
      const panelDelta = Math.max(0, delta - drag.startScrollTop);
      drag.currentTranslate = qrOrderSummaryPanelTranslate(true, drag.maxTranslate + peekHeight, peekHeight, panelDelta);
      setDragTranslate(panelDelta > 0 ? drag.currentTranslate : null);
    } else {
      drag.currentTranslate = qrOrderSummaryPanelTranslate(drag.startTranslate === 0, drag.maxTranslate + peekHeight, peekHeight, delta);
      setDragTranslate(drag.currentTranslate);
    }
  };
  const finishDrag = (event: ReactPointerEvent<HTMLElement>, cancelled = false) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragTranslate(null);
    if (!drag.moved) return;
    suppressClickRef.current = true;
    if (!cancelled) setOpen(qrOrderSummaryPanelIsOpen(drag.currentTranslate, drag.maxTranslate + peekHeight, peekHeight));
    window.setTimeout(() => { suppressClickRef.current = false; }, 250);
  };

  useEffect(() => {
    if (!open) return;
    const body = document.body;
    const root = document.documentElement;
    const scrollY = window.scrollY;
    const previous = {
      position: body.style.position, top: body.style.top, left: body.style.left, right: body.style.right,
      width: body.style.width, overflow: body.style.overflow, overscroll: body.style.overscrollBehavior,
      rootOverflow: root.style.overflow, rootOverscroll: root.style.overscrollBehavior,
    };
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    root.style.overflow = "hidden";
    root.style.overscrollBehavior = "none";

    const scrollBody = bodyRef.current;
    const panelBody = panelBodyRef.current;
    const restoreScrollLock = () => {
      body.style.position = previous.position; body.style.top = previous.top; body.style.left = previous.left;
      body.style.right = previous.right; body.style.width = previous.width; body.style.overflow = previous.overflow;
      body.style.overscrollBehavior = previous.overscroll; root.style.overflow = previous.rootOverflow;
      root.style.overscrollBehavior = previous.rootOverscroll; window.scrollTo(0, scrollY);
    };
    if (!scrollBody || !panelBody) return restoreScrollLock;

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) { touchDragRef.current = null; return; }
      const height = panelRef.current?.getBoundingClientRect().height ?? window.innerHeight * 0.76;
      const scrollsList = scrollBody.contains(event.target as Node);
      touchDragRef.current = { startY: event.touches[0].clientY, startScrollTop: scrollsList ? scrollBody.scrollTop : 0,
        maxTranslate: Math.max(0, height - peekHeight), currentTranslate: 0, scrollsList, draggingPanel: false, moved: false };
    };
    const onTouchMove = (event: TouchEvent) => {
      const drag = touchDragRef.current;
      if (!drag || event.touches.length !== 1) return;
      const delta = event.touches[0].clientY - drag.startY;
      if (!drag.moved && Math.abs(delta) < 4) return;
      drag.moved = true;
      const panelDelta = Math.max(0, delta - drag.startScrollTop);
      if (!drag.scrollsList) {
        if (event.cancelable) event.preventDefault();
        if (delta <= 0) return;
      }
      if (!drag.draggingPanel && panelDelta <= 0) return;
      drag.draggingPanel = true;
      if (event.cancelable) event.preventDefault();
      scrollBody.scrollTop = Math.max(0, drag.startScrollTop - delta);
      drag.currentTranslate = qrOrderSummaryPanelTranslate(true, drag.maxTranslate + peekHeight, peekHeight, panelDelta);
      setDragTranslate(drag.currentTranslate);
    };
    const finishTouchDrag = (cancelled: boolean) => {
      const drag = touchDragRef.current;
      touchDragRef.current = null;
      if (!drag?.draggingPanel) return;
      setDragTranslate(null);
      if (!cancelled) setOpen(qrOrderSummaryPanelIsOpen(drag.currentTranslate, drag.maxTranslate + peekHeight, peekHeight));
    };
    const onTouchEnd = () => finishTouchDrag(false);
    const onTouchCancel = () => finishTouchDrag(true);
    panelBody.addEventListener("touchstart", onTouchStart, { passive: true });
    panelBody.addEventListener("touchmove", onTouchMove, { passive: false });
    panelBody.addEventListener("touchend", onTouchEnd, { passive: true });
    panelBody.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      panelBody.removeEventListener("touchstart", onTouchStart);
      panelBody.removeEventListener("touchmove", onTouchMove);
      panelBody.removeEventListener("touchend", onTouchEnd);
      panelBody.removeEventListener("touchcancel", onTouchCancel);
      touchDragRef.current = null;
      restoreScrollLock();
    };
  }, [open]);

  return <section aria-label="주문집계 패널" className="fixed inset-x-0 z-40 mx-auto flex w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[#E1E5E3] shadow-none transition-transform duration-300 ease-out motion-reduce:transition-none"
    ref={panelRef} style={{ bottom: QR_BOTTOM_NAV_HEIGHT, height: "min(76dvh, 560px)", maxHeight: "calc(100dvh - 5.25rem - env(safe-area-inset-bottom))",
      transform: dragTranslate !== null ? `translateY(${dragTranslate}px)` : `translateY(${open ? "0px" : "calc(100% - 68px)"})`, transitionDuration: dragTranslate !== null ? "0ms" : undefined }}>
    <button aria-controls="qr-order-summary-body" aria-expanded={open} className="flex h-[68px] w-full shrink-0 touch-none flex-col items-center justify-center gap-2 bg-[#414D4A] px-4 text-left text-white" onClick={event => {
      if (suppressClickRef.current) { event.preventDefault(); suppressClickRef.current = false; return; }
      setOpen(value => !value);
    }} onPointerCancel={event => finishDrag(event, true)} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={event => finishDrag(event)} type="button">
      <span aria-hidden="true" className="h-1 w-10 shrink-0 rounded-full bg-[#C8CECC]" />
      <span className="flex min-w-0 w-full items-center gap-2 leading-tight">
        <strong className="shrink-0 text-sm">주문집계</strong>
        {peopleLabel && <span className="min-w-0 truncate text-xs font-medium text-[#DFE5E2]">{peopleLabel}</span>}
        <strong className="ml-auto shrink-0 whitespace-nowrap text-sm tabular-nums">{amount}</strong>
      </span>
    </button>
    <div className="flex min-h-0 flex-1 flex-col bg-[#F7F8F7] text-slate-900" id="qr-order-summary-body" inert={!open} onPointerCancel={event => finishDrag(event, true)} onPointerDown={startBodyDrag} onPointerMove={moveDrag} onPointerUp={event => finishDrag(event)} ref={panelBodyRef}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2" ref={bodyRef}>{children}</div>
      {footer}
    </div>
  </section>;
}

export default function QrOrderHistory({ titleData, notices = [] }: { titleData: QrPublicTitleSettings; notices?: QrPublicNotice[] }) {
  const router = useRouter();
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [accessState, setAccessState] = useState<"AUTH_EXPIRED" | "AUTH_REQUIRED" | "PAYMENT_COMPLETED" | null>(null);
  const [serverOffset, setServerOffset] = useState(0);
  const [now, setNow] = useState(0);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [panelBaseTop, setPanelBaseTop] = useState<number | null>(null);
  const [panelBackgroundStart, setPanelBackgroundStart] = useState(34);
  const [panelBackgroundMinHeight, setPanelBackgroundMinHeight] = useState(0);
  const panelSnapIndexRef = useRef<PanelSnapIndex>(1);
  const panelTitleHeightRef = useRef(68);
  const panelDragRef = useRef<PanelDrag | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const panelSpacerRef = useRef<HTMLDivElement>(null);
  const panelSectionRef = useRef<HTMLElement | null>(null);
  const panelGeometryFrameRef = useRef<number | null>(null);
  const initialPanelScrollSetRef = useRef(false);
  const pointerFallbackRef = useRef<((event: PointerEvent) => void) | null>(null);
  const inviteRequestRef = useRef(false);
  const openInviteParamHandledRef = useRef(false);
  const refreshSequenceRef = useRef(0);

  const setPanelSnap = (index: QrPanelSnapIndex) => {
    panelSnapIndexRef.current = index;
    const geometry = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current);
    window.scrollTo({ top: qrPanelDocumentScrollTop(geometry, index), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const startPanelDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const mouseDrag = event.pointerType === "mouse" && event.button === 0;
    const touchHeaderDrag = event.pointerType === "touch" && Boolean(target.closest('[data-qr-menu-background-anchor="title"]'));
    if ((!mouseDrag && !touchHeaderDrag) ||
      target.closest("button, a, input, select, textarea, [role=button], [role=dialog], [contenteditable=true]")) return;
    if (panelDragRef.current) return;
    const geometry = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current);
    const panelTop = panelSectionRef.current?.getBoundingClientRect().top ?? geometry.baseTop;
    const stops = geometry.offsets.map(offset => geometry.baseTop + offset);
    const startSnapIndex = stops.reduce<PanelSnapIndex>((closest, stop, index) =>
      Math.abs(stop - panelTop) < Math.abs(stops[closest] - panelTop) ? index as PanelSnapIndex : closest, 1);
    panelDragRef.current = { pointerId: event.pointerId, startY: event.clientY, startScrollTop: window.scrollY,
      startSnapIndex, startedAt: event.timeStamp, moved: false };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      const finishFromWindow = (nativeEvent: PointerEvent) => finishPanelDrag(nativeEvent, nativeEvent.type !== "pointerup");
      pointerFallbackRef.current = finishFromWindow;
      window.addEventListener("pointerup", finishFromWindow);
      window.addEventListener("pointercancel", finishFromWindow);
    }
  };
  const movePanelDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = panelDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.abs(event.clientY - drag.startY) < 4) return;
    drag.moved = true;
    event.preventDefault();
    const requestedScrollTop = drag.startScrollTop - (event.clientY - drag.startY);
    const geometry = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current);
    const maxPanelScroll = Math.max(0, geometry.baseTop + geometry.offsets[2] - 6);
    window.scrollTo(0, Math.min(maxPanelScroll, Math.max(0, requestedScrollTop)));
  };
  const finishPanelDrag = (event: Pick<PointerEvent, "pointerId" | "clientY" | "timeStamp">, cancelled = false) => {
    const drag = panelDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    panelDragRef.current = null;
    if (pointerFallbackRef.current) {
      window.removeEventListener("pointerup", pointerFallbackRef.current);
      window.removeEventListener("pointercancel", pointerFallbackRef.current);
      pointerFallbackRef.current = null;
    }
    if (!drag.moved) return;
    const geometry = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current);
    const stops = geometry.offsets.map(offset => geometry.baseTop + offset);
    const currentPanelTop = panelSectionRef.current?.getBoundingClientRect().top ?? stops[1];
    let targetIndex = stops.reduce<PanelSnapIndex>((closest, stop, index) =>
      Math.abs(stop - currentPanelTop) < Math.abs(stops[closest] - currentPanelTop) ? index as PanelSnapIndex : closest, 1);
    if (!cancelled) {
      const delta = event.clientY - drag.startY;
      const velocity = delta / Math.max(1, event.timeStamp - drag.startedAt);
      if (drag.startSnapIndex > 0 && (delta <= -28 || velocity < -0.35)) targetIndex = (drag.startSnapIndex - 1) as PanelSnapIndex;
      else if (drag.startSnapIndex < 2 && (delta >= 28 || velocity > 0.35)) targetIndex = (drag.startSnapIndex + 1) as PanelSnapIndex;
    }
    setPanelSnap(targetIndex);
  };

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const previousMinHeight = main.style.minHeight;
    const resize = () => {
      const previousPanelTop = panelSectionRef.current?.getBoundingClientRect().top ?? null;
      const titleCard = document.querySelector<HTMLElement>('[data-qr-menu-background-anchor="title"]');
      if (titleCard) {
        const cardRect = titleCard.getBoundingClientRect();
        const measuredHeight = cardRect.height;
        panelTitleHeightRef.current = measuredHeight;
      }
      const geometry = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current);
      const flowTop = geometry.baseTop + geometry.offsets[2];
      const maxPanelScroll = Math.max(0, flowTop - 6);
      panelSpacerRef.current?.style.setProperty("height", `${flowTop}px`);
      main.style.minHeight = `${Math.max(window.visualViewport?.height ?? window.innerHeight, (window.visualViewport?.height ?? window.innerHeight) + maxPanelScroll)}px`;
      setPanelBaseTop(flowTop);
      const panelTop = panelSectionRef.current?.getBoundingClientRect().top ?? flowTop;
      const titleTop = titleCard?.getBoundingClientRect().top ?? panelTop;
      const backgroundStart = Math.max(0, titleTop - panelTop + panelTitleHeightRef.current / 2);
      setPanelBackgroundStart(backgroundStart);
      setPanelBackgroundMinHeight(qrPanelBackdropMinHeight(geometry.viewportHeight, backgroundStart, geometry.bottomReserved));
      if (panelGeometryFrameRef.current !== null) window.cancelAnimationFrame(panelGeometryFrameRef.current);
      panelGeometryFrameRef.current = window.requestAnimationFrame(() => {
        panelGeometryFrameRef.current = null;
        const targetScrollTop = initialPanelScrollSetRef.current && previousPanelTop !== null
          ? flowTop - previousPanelTop
          : qrPanelDocumentScrollTop(geometry, 1);
        window.scrollTo(0, Math.min(maxPanelScroll, Math.max(0, targetScrollTop)));
        initialPanelScrollSetRef.current = true;
      });
    };
    const updateSnapIndex = () => {
      const panelTop = panelSectionRef.current?.getBoundingClientRect().top;
      if (panelTop === undefined || panelTop === null) return;
      const geometry = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current);
      const stops = geometry.offsets.map(offset => geometry.baseTop + offset);
      panelSnapIndexRef.current = stops.reduce<PanelSnapIndex>((closest, stop, index) =>
        Math.abs(stop - panelTop) < Math.abs(stops[closest] - panelTop) ? index as PanelSnapIndex : closest, 1);
    };
    const titleCard = document.querySelector<HTMLElement>('[data-qr-menu-background-anchor="title"]');
    const observer = titleCard && typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (titleCard && observer) observer.observe(titleCard);
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener("resize", resize);
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", updateSnapIndex, { passive: true });
    resize();
    return () => {
      observer?.disconnect();
      visualViewport?.removeEventListener("resize", resize);
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", updateSnapIndex);
      if (panelGeometryFrameRef.current !== null) window.cancelAnimationFrame(panelGeometryFrameRef.current);
      panelGeometryFrameRef.current = null;
      main.style.minHeight = previousMinHeight;
    };
  }, [titleData.photos.length]);

  useEffect(() => () => {
    if (pointerFallbackRef.current) {
      window.removeEventListener("pointerup", pointerFallbackRef.current);
      window.removeEventListener("pointercancel", pointerFallbackRef.current);
    }
    pointerFallbackRef.current = null;
    panelDragRef.current = null;
  }, []);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const requestSequence = ++refreshSequenceRef.current;
    const response = await fetch("/api/qr/table-orders", { cache: "no-store", credentials: "same-origin", signal });
    const data = await readJsonResponse(response, response.url, "API request") as Payload;
    if (signal?.aborted || requestSequence !== refreshSequenceRef.current) return;
    if (response.ok && data.success && data.accessState === "PAYMENT_COMPLETED") {
      setPayload({ ...data, orders: [], items: [] });
      setAccessState("PAYMENT_COMPLETED");
      setError("");
      setInvite(null);
      setShareOpen(false);
      return;
    }
    if (!response.ok || !data.success) {
      const failure = new Error(data.message ?? "주문내역을 불러오지 못했습니다.") as Error & { status: number; code?: string };
      failure.status = response.status;
      failure.code = typeof data.code === "string" ? data.code : undefined;
      throw failure;
    }
    setPayload(data);
    setAccessState(null);
    setServerOffset((data.serverNow ?? Date.now()) - Date.now());
    setError("");
    if ((data.ownRequests?.length ?? 0) === 0 && (data.posOrders?.length ?? 0) === 0 && (data.orders?.length ?? 0) === 0) router.replace("/qrorder/order");
  }, [router]);

  useEffect(() => {
    let mounted = true;
    let inFlight = false;
    let activeController: AbortController | null = null;
    const load = () => {
      if (!mounted || inFlight || document.visibilityState === "hidden") return;
      inFlight = true;
      activeController = new AbortController();
      void refresh(activeController.signal).catch(reason => {
        if (!mounted || activeController?.signal.aborted) return;
        const status = reason instanceof Error ? (reason as Error & { status?: number }).status : undefined;
        const code = reason instanceof Error ? (reason as Error & { code?: string }).code : undefined;
        if (status === 401 || status === 409) {
          setPayload(null);
          setAccessState(code === "AUTH_EXPIRED" ? "AUTH_EXPIRED" : "AUTH_REQUIRED");
          setError("");
          setInvite(null);
          setShareOpen(false);
        } else {
          setError(reason instanceof Error ? reason.message : "주문내역을 불러오지 못했습니다.");
        }
      }).finally(() => {
        inFlight = false;
        activeController = null;
      });
    };
    const refreshWhenVisible = () => { if (document.visibilityState === "visible") load(); };
    const poll = window.setInterval(load, 5000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", load);
    window.addEventListener("online", load);
    load();
    return () => {
      mounted = false;
      activeController?.abort();
      window.clearInterval(poll);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("focus", load);
      window.removeEventListener("online", load);
    };
  }, [refresh]);

  const orders = payload?.orders ?? emptyOrders;
  const items = payload?.items ?? emptyItems;
  const ownPendingRequests = (payload?.ownRequests ?? emptyOwnRequests).filter(order => order.status !== "ACCEPTED");
  const ownRequestItems = payload?.ownRequestItems ?? [];
  const posOrders = payload?.posOrders ?? emptyPosOrders;
  const posItems = payload?.posItems ?? emptyPosItems;
  const unifiedRounds = useMemo(() => buildUnifiedQrOrderRounds(orders, items, posOrders, posItems), [items, orders, posItems, posOrders]);
  const confirmedSummary = payload?.confirmedSummary;
  const aggregateItems = confirmedSummary?.items ?? [];
  const visibleAggregateItems = aggregateItems.filter(item => item.itemType !== "COMPONENT");
  const confirmedPromotions = payload?.confirmedPromotions ?? [];
  const aggregatePromotions = mapConfirmedPromotions(visibleAggregateItems, confirmedPromotions, true);
  const manualDiscount = Math.max(0, (confirmedSummary?.discountAmount ?? 0) - confirmedPromotions.reduce((sum, item) => sum + item.amount, 0));
  const canUseOrderAction = Boolean(payload?.success && accessState === null);
  const showSummaryPanel = Boolean(payload?.canViewCurrentVisitOrders && accessState !== "PAYMENT_COMPLETED");
  const summaryPeopleLabel = qrOrderSummaryPeopleLabel(payload?.confirmedPeople ?? null);
  const summaryAmount = confirmedSummary ? won(confirmedSummary.totalAmount) : "—";
  const serverNow = now ? now + serverOffset : payload?.serverNow ?? 0;
  const inviteIsValid = Boolean(invite && Date.parse(invite.expiresAt) > serverNow);

  const createInvite = useCallback(async () => {
    if (!payload?.canViewOrders || accessState !== null) return;
    if (inviteRequestRef.current) return;
    inviteRequestRef.current = true;
    setShareBusy(true);
    setShareError("");
    setShareMessage("");
    try {
      const response = await fetch("/api/qr/order-invites", { method: "POST", credentials: "same-origin" });
      const result = await readJsonResponse(response, response.url, "API request") as { success?: boolean; url?: string; expiresAt?: string; message?: string };
      if (!response.ok || !result.success || !result.url || !result.expiresAt) {
        throw new Error(result.message ?? "함께 주문할 QR을 만들지 못했습니다.");
      }
      const qrData = await QRCode.toDataURL(result.url, { width: 280, margin: 1, errorCorrectionLevel: "M" });
      setInvite({ url: result.url, qrData, expiresAt: result.expiresAt });
    } catch (reason) {
      setShareError(reason instanceof Error ? reason.message : "함께 주문할 QR을 만들지 못했습니다.");
    } finally {
      inviteRequestRef.current = false;
      setShareBusy(false);
    }
  }, [accessState, payload?.canViewOrders]);

  const openShare = useCallback(() => {
    if (!payload?.canViewOrders || accessState !== null) return;
    setShareOpen(true);
    setShareError("");
    const reusableInvite = invite && Date.parse(invite.expiresAt) > serverNow;
    if (!reusableInvite) void createInvite();
  }, [accessState, createInvite, invite, payload?.canViewOrders, serverNow]);

  useEffect(() => {
    if (openInviteParamHandledRef.current || !payload?.canViewOrders || accessState !== null) return;
    if (new URLSearchParams(window.location.search).get("openInvite") !== "1") return;
    openInviteParamHandledRef.current = true;
    const timer = window.setTimeout(openShare, 0);
    return () => window.clearTimeout(timer);
  }, [accessState, openShare, payload?.canViewOrders]);

  const copyInvite = async () => {
    if (!invite) return;
    try {
      let copied = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(invite.url);
          copied = true;
        } catch { /* Try the browser selection fallback below. */ }
      }
      if (!copied) {
        const input = document.createElement("textarea");
        input.value = invite.url;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.append(input);
        input.select();
        copied = document.execCommand("copy");
        input.remove();
      }
      if (!copied) throw new Error("copy failed");
      setShareMessage("주문 링크를 복사했습니다.");
    } catch {
      setShareError("링크를 복사하지 못했습니다. 주소를 길게 눌러 복사해 주세요.");
    }
  };

  const shareInvite = async () => {
    if (!invite) return;
    if (!navigator.share) {
      await copyInvite();
      return;
    }
    try {
      await navigator.share({ title: "함께 주문하기", text: `테이블 ${payload?.tableNo ?? ""}에서 함께 주문해 주세요.`, url: invite.url });
      setShareMessage("주문 링크를 공유했습니다.");
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      await copyInvite();
    }
  };

  return <main className="isolate min-h-svh w-full overflow-x-clip bg-white text-slate-900" ref={mainRef} style={{ paddingBottom: showSummaryPanel ? `calc(${QR_BOTTOM_NAV_HEIGHT} + 80px)` : QR_BOTTOM_NAV_HEIGHT }}>
    {titleData.photos.length > 0 && <QrTitleCarousel fixedHero onTap={() => setPanelSnap(nextQrOrderPanelSnap(panelSnapIndexRef.current, "show-image"))} photos={titleData.photos} />}
    <div aria-hidden="true" ref={panelSpacerRef} style={{ height: panelBaseTop === null ? titleData.photos.length ? "75vw" : "62dvh" : `${panelBaseTop}px` }} />
    <section aria-label="주문내역 패널" className="relative z-20 mx-auto w-full max-w-2xl" ref={panelSectionRef} data-qr-content-start
      onLostPointerCapture={event => finishPanelDrag(event.nativeEvent, true)} onPointerCancel={event => finishPanelDrag(event.nativeEvent, true)}
      onPointerDown={startPanelDrag} onPointerMove={movePanelDrag} onPointerUp={event => finishPanelDrag(event.nativeEvent)}
      style={{ touchAction: "pan-y pinch-zoom" }}>
        <div className="relative">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-0 bg-white" style={{ top: `${panelBackgroundStart}px`, minHeight: `${panelBackgroundMinHeight}px` }} />
          <div className="relative z-10">
            <QrStoreTitle fixedHero orderHistoryHeader notices={notices} onShareTableQr={payload?.canViewOrders && accessState === null ? openShare : undefined} screenSettings={titleData.screenSettings} settings={titleData} />
            <div className="mx-auto mt-4 max-w-lg px-4 pb-4">
      {accessState === "AUTH_EXPIRED" && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">인증 시간이 만료되었습니다.</p>}
      {accessState === "AUTH_REQUIRED" && <p className="mt-3 rounded-xl bg-slate-100 p-3 text-sm text-slate-700" role="status">테이블 QR을 스캔해 주세요.</p>}
      {accessState === "PAYMENT_COMPLETED" && <div className="mt-3 rounded-xl bg-emerald-50 p-4 text-center text-emerald-800" role="status">
        <p className="font-bold">결제가 완료되었습니다.</p>
        <p className="mt-1 text-sm">이용해 주셔서 감사합니다.</p>
      </div>}
      {error && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
      {!payload && !error && accessState === null && <p className="py-5 text-center text-sm text-slate-500">주문내역을 불러오는 중입니다.</p>}
      {payload && accessState !== "PAYMENT_COMPLETED" && ownPendingRequests.length > 0 && <section aria-label="내 주문 요청" className="mt-3">
        {ownPendingRequests.map(request => {
          const requestItems = ownRequestItems.filter(item => Number(item.qrOrderId) === Number(request.qrOrderId));
          const discounts = payload.pendingPromotions?.[request.qrOrderId] ?? [];
          const mapped = mapQrPromotionDiscounts(requestItems.map(item => ({ menuId: Number(item.menuId), unitPrice: Number(item.unitPrice) })), discounts);
          const estimatedTotal = Math.max(0, Number(request.totalAmount) - discounts.reduce((sum, discount) => sum + discount.amount, 0));
          const peopleLabel = qrRequestPeopleLabel(request);
          return <article className="border-b border-slate-200 py-2" key={request.qrOrderId}>
          <div className="-mx-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[10px] bg-[#F1F5F9] px-2.5 py-1.5">
            <h2 className="shrink-0 whitespace-nowrap text-sm font-bold">주문요청(<time className="font-normal text-slate-500" dateTime={request.orderedAt}>{orderTime(request.orderedAt)}</time>)</h2>
            <span className={`min-w-[3.5rem] flex-1 text-center text-xs font-semibold ${request.status === "PENDING" ? "text-amber-700" : "text-red-600"}`}>
              {request.status === "PENDING" ? qrOrderApprovalStatusLabel("PENDING") : request.status === "REJECTED" ? qrOrderApprovalStatusLabel("REJECTED") : "요청 취소"}
            </span>
            <strong className="ml-auto shrink-0 whitespace-nowrap text-right text-sm tabular-nums">{amountNumber(estimatedTotal)}{peopleLabel && <small className="ml-0.5 text-xs font-medium">{peopleLabel}</small>}</strong>
          </div>
          {request.note && request.status === "REJECTED" && <p className="mt-1 text-xs text-red-600">{request.note}</p>}
          <ul className="mt-1 divide-y divide-slate-100">{requestItems.map((item, index) =>
            <li className="grid grid-cols-[minmax(0,1fr)_3rem_5.5rem] items-center gap-x-2 py-1 text-sm" key={item.qrOrderItemId}>
              <span className="min-w-0 break-words">{item.itemName}{item.options.length > 0 && <small className="block break-words text-slate-500">{item.options.map(option => option.optionName).join(" · ")}</small>}{mapped.byLine.get(index)?.map(discount => <small className="block text-red-700" key={discount.promotionId}>{discount.name}</small>)}</span>
              <span className="whitespace-nowrap text-center font-semibold tabular-nums">× {item.qty}</span>
              <span className="whitespace-nowrap text-right tabular-nums">{won(item.totalAmount)}{mapped.byLine.get(index)?.map(discount => <small className="block text-red-700" key={discount.promotionId}>− {won(discount.amount)}</small>)}</span>
            </li>)}</ul>
          {mapped.unassigned.map(discount => <p className="flex justify-between text-xs text-red-700" key={discount.promotionId}><span>{discount.name}</span><span>− {won(discount.amount)}</span></p>)}
        </article>; })}
      </section>}
      {payload?.canViewCurrentVisitOrders && accessState !== "PAYMENT_COMPLETED" && <section aria-label="주문 내역" className="mt-3">
        {unifiedRounds.length > 0 ? unifiedRounds.map((round, index) => {
          const acceptedPosOrder = round.source === "QR" ? round.acceptedPosOrder : null;
          const acceptedAt = acceptedPosOrder?.orderedAt ?? round.order.orderedAt;
          const orderStatus = acceptedPosOrder?.status === "CANCELLED" || acceptedPosOrder?.status === "COMPLETED"
            ? acceptedPosOrder.status : round.order.status;
          const roundAmount = acceptedPosOrder?.effectiveTotalAmount ?? (round.source === "POS" ? round.order.effectiveTotalAmount : round.order.totalAmount);
          const roundOrderId = round.source === "POS" ? round.order.orderId : acceptedPosOrder?.orderId;
          const roundPromotions = confirmedPromotions.filter(discount => discount.orderId === roundOrderId);
          const roundItems = (round.source === "QR" ? round.acceptedPosItems : round.items).filter(item => item.itemType !== "COMPONENT");
          const roundMapped = mapConfirmedPromotions(roundItems.map(item => ({ orderItemIds: [item.orderItemId] })), roundPromotions, false);
          const roundDiscount = roundPromotions.reduce((sum, discount) => sum + discount.amount, 0);
          const renderPosItem = (item: PosOrderItem) => {
            const discounts = roundMapped.byRow.get(roundItems.indexOf(item)) ?? [];
            const progress = getQrCookingProgress({ orderStatus: round.source === "QR" ? round.order.status : "ACCEPTED", stage: item.stage,
              postCookTimerEligible: item.postCookTimerEligible, postCookTimerMinutes: item.postCookTimerMinutes,
              postCookTimerStartedAtMs: item.postCookTimerStartedAtMs }, serverNow);
            return <li className="py-2" key={item.orderItemId}>
              <div className="grid grid-cols-[minmax(0,1fr)_3rem_5.5rem] items-center gap-x-2">
                <div className="flex min-w-0 flex-col">
                  <span className={`min-w-0 break-words font-medium ${item.effectiveQty <= 0 ? "text-slate-400 line-through" : ""}`}>{item.itemName}</span>
                  {item.options.length > 0 && <span className="min-w-0 break-words text-xs text-slate-500">{item.options.map(option => qrOrderOptionDisplayLabel(option.optionName, option.qty, item.effectiveQty)).join(" · ")}</span>}
                  {discounts.map((discount, index) => <span className="text-xs text-red-700" key={index}>{discount.name}</span>)}
                </div>
                {item.effectiveQty > 0 ? <span className="whitespace-nowrap text-center font-semibold tabular-nums">× {item.effectiveQty}</span>
                  : <span className="text-center text-xs text-slate-400">취소</span>}
                <span className={`whitespace-nowrap text-right tabular-nums ${item.effectiveQty <= 0 ? "text-slate-400" : ""}`}><strong>{won(item.effectiveTotalAmount)}</strong>{discounts.map((discount, index) => <small className="block text-red-700" key={index}>− {won(discount.amount)}</small>)}</span>
              </div>
              {(round.source === "POS" || acceptedPosOrder) && item.showCookingProgress && item.effectiveQty > 0 && progress && <QrCookingProgressLine kdsKind={item.kdsKind} progress={progress} />}
            </li>;
          };
          return <div key={`${round.source}-${round.source === "QR" ? round.order.qrOrderId : round.order.orderId}`}>
            <article className="py-2">
              <div className="-mx-1 flex items-center gap-2 rounded-[10px] bg-[#F1F5F9] px-3 py-1.5">
                <h2 className="shrink-0 whitespace-nowrap font-bold">주문 (<time className="font-normal text-slate-500" dateTime={acceptedAt}>{orderTime(acceptedAt)}</time>)</h2>
                {round.source === "QR" ? <>
                  <span className={`min-w-0 flex-1 truncate whitespace-nowrap text-center text-xs font-semibold ${round.order.status === "PENDING" ? "text-amber-700" : round.order.status === "ACCEPTED" ? "text-blue-700" : round.order.status === "REJECTED" ? "text-red-600" : "text-slate-500"}`}>
                    {orderStatus === "CANCELLED" ? "주문 취소" : orderStatus === "COMPLETED" ? "결제 완료" : round.order.status === "PENDING" ? qrOrderApprovalStatusLabel("PENDING") : round.order.status === "REJECTED" ? qrOrderApprovalStatusLabel("REJECTED") : qrOrderApprovalStatusLabel("ACCEPTED")}
                  </span>
                  <strong className="shrink-0 whitespace-nowrap text-sm tabular-nums">{won(Math.max(0, Number(roundAmount) - roundDiscount))}</strong>
                </> : <>
                  <span className="min-w-0 flex-1 truncate whitespace-nowrap text-center text-xs font-semibold">
                    <span className="text-blue-700">POS</span>
                    {round.order.status === "CANCELLED" && <span className="text-slate-500"> · 주문 취소</span>}
                    {round.order.status === "COMPLETED" && <span className="text-slate-500"> · 결제 완료</span>}
                  </span>
                  <strong className="shrink-0 whitespace-nowrap text-sm tabular-nums">{won(Math.max(0, Number(roundAmount) - roundDiscount))}</strong>
                </>}
              </div>
              <ul className="mt-1 divide-y divide-slate-200">{roundItems.map(renderPosItem)}</ul>
              {roundMapped.unassigned.map((discount, position) => <div className="flex justify-between text-xs text-red-700" key={position}><span>{discount.name}</span><span>− {won(discount.amount)}</span></div>)}
            </article>
            {index === unifiedRounds.length - 1 ? <QrSummaryDivider /> : <QrReceiptDivider />}
          </div>;
        }) : <p className="py-4 text-center text-sm text-slate-500">표시할 주문 회차가 없습니다.</p>}
      </section>}
            </div>
          </div>
        </div>
    </section>

    {showSummaryPanel && <QrOrderSummaryPanel amount={summaryAmount} peopleLabel={summaryPeopleLabel} footer={<footer className="shrink-0 border-t border-[#E1E5E3] bg-[#F7F8F7] px-4 py-2">
      {confirmedSummary && <div className="flex items-center justify-between gap-3 py-1 text-base leading-5 font-bold text-[#414D4A]">
        <span>주문금액</span><span className="flex items-baseline gap-2 whitespace-nowrap tabular-nums">{confirmedSummary.discountAmount > 0 && <span className="text-sm font-normal text-slate-500 line-through">{won(confirmedSummary.grossAmount)}</span>}<strong>{won(confirmedSummary.totalAmount)}</strong></span>
      </div>}
      {manualDiscount > 0 && <div className="flex items-center justify-between gap-3 py-1 text-sm text-red-600">
        <span>할인금액</span><strong className="shrink-0 tabular-nums">− {won(manualDiscount)}</strong>
      </div>}
      {confirmedSummary && confirmedSummary.prepaidAmount > 0 && <div className="flex items-center justify-between gap-3 py-1 text-sm text-[#414D4A]">
        <span>선결제금액</span><strong className="shrink-0 tabular-nums">− {won(confirmedSummary.prepaidAmount)}</strong>
      </div>}
    </footer>}>
      {visibleAggregateItems.length > 0 ? <ul className="divide-y divide-[#E1E5E3]">{visibleAggregateItems.map((item, index) => <li className="py-2" key={item.menuId}>
        <div className="grid grid-cols-[minmax(0,1fr)_3rem_5.5rem] items-center gap-x-2">
          <div className="flex min-w-0 flex-col">
            <span className="min-w-0 break-words font-medium">{item.itemName}</span>
            {item.optionLabel && <span className="min-w-0 break-words text-xs text-slate-500">{item.optionLabel}</span>}
            {aggregatePromotions.byRow.get(index)?.map((discount, position) => <span className="text-xs text-red-700" key={position}>{discount.name}</span>)}
          </div>
          <span className="whitespace-nowrap text-center font-semibold tabular-nums">× {item.qty}</span>
          <span className="whitespace-nowrap text-right tabular-nums"><strong>{won(item.totalAmount)}</strong>{aggregatePromotions.byRow.get(index)?.map((discount, position) => <small className="block text-red-700" key={position}>− {won(discount.amount)}</small>)}</span>
        </div>
      </li>)}</ul> : <p className="py-3 text-center text-sm text-slate-500">표시할 확정 주문 메뉴가 없습니다.</p>}
      {aggregatePromotions.unassigned.map((discount, index) => <div className="flex justify-between border-t border-[#E1E5E3] py-2 text-xs text-red-700" key={index}><span>{discount.name}</span><span>− {won(discount.amount)}</span></div>)}
    </QrOrderSummaryPanel>}

    <QrBottomNavigation fanDisabled={!canUseOrderAction} orderDisabled={!canUseOrderAction} />

    {shareOpen && <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" onClick={() => setShareOpen(false)}>
      <section aria-labelledby="qr-share-title" aria-modal="true" className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl" onClick={event => event.stopPropagation()} role="dialog">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold" id="qr-share-title">함께 주문하기</h2>
          <button aria-label="닫기" className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-100 text-xl" onClick={() => setShareOpen(false)} type="button">×</button>
        </div>
        <p className="mt-1 text-sm text-slate-600">함께 주문할 사람에게 QR을 공유하세요.</p>
        <p className="mt-3 text-center text-sm font-bold text-slate-700">{payload?.tableNo ? `${payload.tableNo} 테이블` : "테이블 확인 중"}</p>
        {shareBusy && <p className="py-8 text-center text-sm text-slate-500">주문용 QR을 준비하고 있습니다.</p>}
        {shareError && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{shareError}</p>}
        {invite && !inviteIsValid && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-center text-sm text-amber-800">공유 QR이 만료되었습니다. QR 공유를 다시 눌러 새 링크를 준비해 주세요.</p>}
        {invite && inviteIsValid && <>
          <Image alt="함께 주문할 수 있는 QR 코드" className="mx-auto mt-3 size-64 max-w-full object-contain" height={280} src={invite.qrData} unoptimized width={280} />
          <p className="break-all rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{invite.url}</p>
          <p className="mt-1 text-center text-xs text-slate-500">최초 QR 주문 세션 종료까지 유효 · 만료 {dateTime(invite.expiresAt)}</p>
          {shareMessage && <p aria-live="polite" className="mt-2 text-center text-sm font-semibold text-emerald-700">{shareMessage}</p>}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button className="min-h-12 rounded-xl bg-blue-700 px-3 text-sm font-bold text-white" onClick={() => void shareInvite()} type="button">공유</button>
            <button className="min-h-12 rounded-xl border border-blue-200 bg-white px-3 text-sm font-bold text-blue-700" onClick={() => void copyInvite()} type="button">링크 복사</button>
          </div>
        </>}
        <button className="mt-2 min-h-11 w-full rounded-xl bg-slate-100 font-bold text-slate-700" onClick={() => setShareOpen(false)} type="button">닫기</button>
      </section>
    </div>}
  </main>;
}
