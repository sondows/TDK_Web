"use client";
import { readJsonResponse } from "@/lib/api-response";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import QRCode from "qrcode";
import QrStoreTitle from "@/app/qr/QrStoreTitle";
import QrTitleCarousel from "@/app/qr/QrTitleCarousel";
import { buildUnifiedQrOrderRounds } from "@/lib/qr-unified-order-rounds";
import { getQrOrderPanelGeometry, nextQrOrderPanelSnap, qrPanelDocumentScrollTop, type QrPanelSnapIndex } from "@/lib/qr-order-panel-geometry";
import { getQrCookingProgress, type QrCookingProgress } from "@/lib/qr-cooking-progress";
import { qrTitleCenteredBackdropLocalTop, qrTitleElasticOffset, qrTitleInitialDocumentScroll, type QrPublicTitleSettings } from "@/lib/qr-title-model";
import QrBottomNavigation, { QR_BOTTOM_NAV_HEIGHT } from "./QrBottomNavigation";
import QrWebtoonSection from "./QrWebtoonSection";
import QrHomeContent, { type QrHomeContentItem } from "./QrHomeContent";
import QrSectionDivider from "@/app/qr/QrSectionDivider";
import { mapQrPromotionDiscounts, type QrPromotionDiscount } from "@/lib/qr-promotion-preview-model";
import { mapConfirmedPromotions, type QrConfirmedPromotion } from "@/lib/qr-confirmed-promotion-display";
import { resolvePromotionName } from "@/lib/promotion-name-localization";
import { qrPeopleText, qrText } from "@/lib/qr-copy";
import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import { qrRequestPeopleLabel } from "@/lib/qr-order-history-model";
import { qrOrderSummaryPanelIsOpen, qrOrderSummaryPanelTranslate, qrOrderSummaryPeopleLabel } from "@/lib/qr-order-summary-panel-model";
import { qrTranslatedSnapshot, type QrMenuTranslations } from "@/lib/qr-menu-translations";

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
type PanelDrag = { pointerId: number; startY: number; startScrollTop: number; startSnapIndex: QrPanelSnapIndex; startedAt: number; moved: boolean; elastic: boolean };
const emptyOrders: QrOrder[] = [];
const emptyOwnRequests: QrOwnRequest[] = [];
const emptyItems: OrderItem[] = [];
const emptyPosOrders: PosOrder[] = [];
const emptyPosItems: PosOrderItem[] = [];
const amountNumber = (amount: number) => new Intl.NumberFormat("ko-KR").format(Math.round(amount));
const dateTime = (value: string) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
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
  const { locale } = useQrCustomerLanguage();
  const isPot = kdsKind === "POT";
  const steps: Array<{ step: number; label: string; span?: number }> = isPot
    ? [{ step: 1, label: qrText(locale, "waiting") }, { step: 2, label: qrText(locale, "cooking") }, { step: 3, label: qrText(locale, "kitchenDone") }, { step: 4, label: qrText(locale, "tableBoil") }, { step: 5, label: qrText(locale, "cookDone") }]
    : [{ step: 1, label: qrText(locale, "waiting") }, { step: 2, label: qrText(locale, "cooking") }, { step: 3, label: qrText(locale, "cookDone"), span: 3 }];
  const visibleCurrentStep = isPot ? progress.currentStep : Math.min(progress.currentStep, 3);
  const currentLabel = isPot && progress.currentStep === 4
    ? `${qrText(locale, "tableBoil")} ${progress.timerElapsedSegments * 10}%`
    : steps.find(item => item.step === visibleCurrentStep)?.label ?? "";
  return <div aria-label={`${qrText(locale, "cookingProgress")}: ${currentLabel}`} className="mt-2 grid min-w-0 gap-x-[2px]" role="status" style={{ gridTemplateColumns: "17fr 17fr 17fr 29fr 20fr" }}>
    {steps.map(({ step, label, span }) => {
      const current = step === visibleCurrentStep;
      const past = step < visibleCurrentStep;
      const isWaiting = step === 1;
      const isBoil = step === 4;
      const colorClass = current ? "text-blue-700" : isWaiting && !past ? "text-slate-300" : past ? "text-slate-500" : "text-slate-300";
      return <div className={`min-w-0 overflow-visible text-center ${span === 3 ? "col-span-3" : ""}`} key={step}>
        {isBoil && progress.timerSegments > 0 ? <div aria-label={`${qrText(locale, "tableBoil")} ${progress.timerElapsedSegments}/10`} className="grid h-[6px] items-center overflow-hidden rounded-full" style={{ gridTemplateColumns: "repeat(10, minmax(0, 1fr))" }}>
          {Array.from({ length: 10 }, (_, segment) => {
            const segmentActive = segment < progress.timerElapsedSegments;
            return <span className={`block ${segmentActive ? "h-[6px] bg-red-500" : "h-[2px] bg-slate-200"}`} key={segment} />;
          })}
        </div> : <div aria-hidden="true" className="flex h-[6px] items-center"><span className={`block w-full rounded-full ${current ? "h-[6px]" : "h-[2px]"} ${current ? "bg-blue-600" : isWaiting && !past ? "bg-slate-100" : past ? "bg-slate-400" : "bg-slate-200"}`} /></div>}
        <span aria-current={current ? "step" : undefined}
          className={`mt-1 block break-words leading-tight transition-[font-size] duration-150 ease-out motion-reduce:transition-none ${current ? "text-[12px] font-semibold" : "text-[8px]"} ${colorClass}`}>{isBoil && current ? currentLabel : label}</span>
      </div>;
    })}
  </div>;
}

type SummaryPanelDrag = { pointerId: number; startY: number; startTranslate: number; maxTranslate: number; currentTranslate: number; startScrollTop: number; source: "header" | "body"; moved: boolean };
type SummaryPanelTouchDrag = { startY: number; startScrollTop: number; maxTranslate: number; currentTranslate: number; scrollsList: boolean; draggingPanel: boolean; moved: boolean };
function QrOrderSummaryPanel({ amount, peopleLabel, children, footer }: { amount: string; peopleLabel: string; children: ReactNode; footer: ReactNode }) {
  const { locale } = useQrCustomerLanguage();
  const [open, setOpen] = useState(false);
  const [dragTranslate, setDragTranslate] = useState<number | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const panelBodyRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<SummaryPanelDrag | null>(null);
  const touchDragRef = useRef<SummaryPanelTouchDrag | null>(null);
  const suppressClickRef = useRef(false);
  const peekHeight = 40;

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

  return <section aria-label={qrText(locale, "orderSummary")} className={`fixed inset-x-0 z-40 mx-auto flex w-full max-w-2xl flex-col overflow-hidden border border-[#E1E5E3] shadow-none transition-transform duration-300 ease-out motion-reduce:transition-none ${open ? "rounded-t-3xl" : "rounded-t-[12px]"}`}
    ref={panelRef} style={{ bottom: QR_BOTTOM_NAV_HEIGHT, height: "min(76dvh, 560px)", maxHeight: "calc(100dvh - 5.25rem - env(safe-area-inset-bottom))",
      transform: dragTranslate !== null ? `translateY(${dragTranslate}px)` : `translateY(${open ? "0px" : "calc(100% - 40px)"})`, transitionDuration: dragTranslate !== null ? "0ms" : undefined }}>
    <button aria-controls="qr-order-summary-body" aria-expanded={open} className={`${open ? "flex h-[68px] flex-col items-center justify-center gap-2 rounded-t-3xl" : "relative block h-[40px] rounded-t-[12px]"} w-full shrink-0 touch-none bg-[#414D4A] px-4 text-left text-white`} onClick={event => {
      if (suppressClickRef.current) { event.preventDefault(); suppressClickRef.current = false; return; }
      setOpen(value => !value);
    }} onPointerCancel={event => finishDrag(event, true)} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={event => finishDrag(event)} type="button">
      <span aria-hidden="true" className={`shrink-0 rounded-full bg-[#C8CECC] ${open ? "h-1 w-10" : "absolute left-1/2 top-[5px] h-[3px] w-9 -translate-x-1/2"}`} />
      <span className={`flex min-w-0 items-center gap-2 leading-tight ${open ? "w-full" : "absolute inset-x-4 bottom-1"}`}>
        <strong className="shrink-0 text-sm">{qrText(locale, "orderSummary")}</strong>
        {peopleLabel && <span className="min-w-0 break-words text-xs font-medium leading-tight text-[#DFE5E2]">{peopleLabel}</span>}
        <strong className="ml-auto shrink-0 whitespace-nowrap text-right text-sm tabular-nums">{amount}</strong>
      </span>
    </button>
    <div className="flex min-h-0 flex-1 flex-col bg-[#F7F8F7] text-slate-900" id="qr-order-summary-body" inert={!open} onPointerCancel={event => finishDrag(event, true)} onPointerDown={startBodyDrag} onPointerMove={moveDrag} onPointerUp={event => finishDrag(event)} ref={panelBodyRef}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2" ref={bodyRef}>{children}</div>
      {footer}
    </div>
  </section>;
}

export default function QrOrderHistory({ titleData, showAiAssistant = false }: { titleData: QrPublicTitleSettings; showAiAssistant?: boolean }) {
  const { locale } = useQrCustomerLanguage();
  const [displayCatalog, setDisplayCatalog] = useState<{ translations: QrMenuTranslations; menus: Array<{ menuId: number; name: string }>; modifierGroups: Array<{ modifierOptionId: number; optionName: string; linkedMenuId?: number | null }> } | null>(null);
  const [homeContent, setHomeContent] = useState<{ locale: string; top: QrHomeContentItem[]; bottom: QrHomeContentItem[] }>({ locale: "", top: [], bottom: [] });
  const [expandedNoticeIds, setExpandedNoticeIds] = useState<Set<string>>(() => new Set());
  const toggleNotice = (id: string) => setExpandedNoticeIds(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  useEffect(() => {
    let controller: AbortController | null = null;
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      controller?.abort();
      const current = new AbortController();
      controller = current;
      fetch("/api/qr/menu-catalog", { cache: "no-store", signal: current.signal })
        .then(response => response.ok ? response.json() : null)
        .then(data => { if (!current.signal.aborted && data?.success && Array.isArray(data.menus) && Array.isArray(data.modifierGroups)) setDisplayCatalog(data); })
        .catch(() => { /* Order history stays available when the catalog cannot be loaded. */ });
    };
    refresh();
    const timer = window.setInterval(refresh, 45_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller?.abort(); window.clearInterval(timer); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [locale]);
  useEffect(() => {
    let controller: AbortController | null = null;
    const fetchArea = async (position: "top" | "bottom", signal: AbortSignal): Promise<QrHomeContentItem[] | null> => {
      const path = `/api/qr/content?screen=order_history&position=${position}&locale=${encodeURIComponent(locale)}`;
      try {
        const response = await fetch(path, { cache: "no-store", signal });
        if (!response.ok) return null;
        const payload = await readJsonResponse<{ success?: boolean; items?: QrHomeContentItem[] }>(response, path, `qr-home-content-${position}`);
        return payload.success && Array.isArray(payload.items) ? payload.items : null;
      } catch { return null; }
    };
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      controller?.abort();
      const current = new AbortController();
      controller = current;
      void Promise.all([fetchArea("top", current.signal), fetchArea("bottom", current.signal)]).then(([top, bottom]) => {
        if (current.signal.aborted) return;
        if (top) setExpandedNoticeIds(previous => {
          const visibleIds = new Set(top.map(item => item.id));
          const next = new Set([...previous].filter(id => visibleIds.has(id)));
          return next.size === previous.size ? previous : next;
        });
        setHomeContent(previous => ({
          locale,
          top: top ?? (previous.locale === locale ? previous.top : []),
          bottom: bottom ?? (previous.locale === locale ? previous.bottom : []),
        }));
      });
    };
    refresh();
    const timer = window.setInterval(refresh, 45_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [locale]);
  const displayOrderName = (menuId: number | string, snapshot: string) => qrTranslatedSnapshot(displayCatalog?.translations, locale, `M:${menuId}:name`, snapshot, displayCatalog?.menus.find(menu => menu.menuId === Number(menuId))?.name);
  const won = (amount: string | number) => locale === "ko" ? `${new Intl.NumberFormat("ko-KR").format(Math.round(Number(amount) || 0))}원` : new Intl.NumberFormat(locale, { style:"currency", currency:"KRW", maximumFractionDigits:0 }).format(Math.round(Number(amount) || 0));
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [accessState, setAccessState] = useState<"AUTH_EXPIRED" | "AUTH_REQUIRED" | "PAYMENT_COMPLETED" | null>(null);
  const requiresRescan = accessState === "AUTH_EXPIRED" || accessState === "AUTH_REQUIRED";
  const [serverOffset, setServerOffset] = useState(0);
  const [now, setNow] = useState(0);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState<"" | "genericError" | "linkCopyFailed">("");
  const [shareMessage, setShareMessage] = useState<"" | "linkCopied" | "linkShared">("");
  const [panelBaseTop, setPanelBaseTop] = useState<number | null>(null);
  const panelSnapIndexRef = useRef<PanelSnapIndex>(1);
  const panelTitleHeightRef = useRef(68);
  const panelDragRef = useRef<PanelDrag | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const panelSpacerRef = useRef<HTMLDivElement>(null);
  const panelSectionRef = useRef<HTMLElement | null>(null);
  const panelGeometryFrameRef = useRef<number | null>(null);
  const panelElasticResetTimerRef = useRef<number | null>(null);
  const panelBackdropRef = useRef<HTMLDivElement>(null);
  const activateHistoryRef = useRef<(() => void) | null>(null);
  const onWebtoonHome = useCallback(() => activateHistoryRef.current?.(), []);
  const pathname = usePathname();
  const pointerFallbackRef = useRef<((event: PointerEvent) => void) | null>(null);
  const inviteRequestRef = useRef(false);
  const openInviteParamHandledRef = useRef(false);
  const refreshSequenceRef = useRef(0);

  const setPanelSnap = (index: QrPanelSnapIndex) => {
    panelSnapIndexRef.current = index;
    const geometry = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current);
    window.scrollTo({ top: qrPanelDocumentScrollTop(geometry, index), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const updatePanelBackdrop = useCallback(() => {
    const section = panelSectionRef.current;
    const backdrop = panelBackdropRef.current;
    if (!section || !backdrop) return;
    const title = section.querySelector<HTMLElement>('[data-qr-menu-background-anchor="title"]');
    const hero = document.querySelector<HTMLElement>("[data-qr-fixed-hero]");
    if (!title) return;
    const titleRect = title.getBoundingClientRect();
    const sectionTop = section.getBoundingClientRect().top;
    const heroBottom = hero?.getBoundingClientRect().bottom;
    const screenTop = titleRect.top + titleRect.height / 2;
    const localTop = heroBottom === undefined
      ? Math.max(0, screenTop - sectionTop)
      : qrTitleCenteredBackdropLocalTop(titleRect.top, titleRect.height, sectionTop);
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    const bottomReserved = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current).bottomReserved;
    backdrop.style.top = `${localTop}px`;
    backdrop.style.minHeight = `${Math.max(0, viewportHeight - screenTop - bottomReserved)}px`;
  }, [titleData.photos.length]);
  const startPanelDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const mouseDrag = event.pointerType === "mouse" && event.button === 0;
    const touchHeaderDrag = event.pointerType === "touch" && Boolean(target.closest('[data-qr-menu-background-anchor="title"]'));
    if ((!mouseDrag && !touchHeaderDrag) ||
      target.closest("button, a, input, select, textarea, [role=button], [role=dialog], [contenteditable=true], [data-qr-history-bottom-content]")) return;
    if (panelDragRef.current) return;
    const geometry = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current);
    const panelTop = panelSectionRef.current?.getBoundingClientRect().top ?? geometry.baseTop;
    const stops = geometry.offsets.map(offset => geometry.baseTop + offset);
    const startSnapIndex = stops.reduce<PanelSnapIndex>((closest, stop, index) =>
      Math.abs(stop - panelTop) < Math.abs(stops[closest] - panelTop) ? index as PanelSnapIndex : closest, 1);
    panelDragRef.current = { pointerId: event.pointerId, startY: event.clientY, startScrollTop: window.scrollY,
      startSnapIndex, startedAt: event.timeStamp, moved: false, elastic: false };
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
    const pullDistance = event.clientY - drag.startY;
    const requestedScrollTop = drag.startScrollTop - pullDistance;
    const geometry = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current);
    const maxPanelScroll = Math.max(0, geometry.baseTop + geometry.offsets[2]);
    if (titleData.photos.length > 0 && drag.startScrollTop <= 1 && pullDistance > 0) {
      drag.elastic = true;
      const section = panelSectionRef.current;
      if (section) {
        if (panelElasticResetTimerRef.current !== null) window.clearTimeout(panelElasticResetTimerRef.current);
        section.style.transition = "none";
        section.style.transform = `translateY(${qrTitleElasticOffset(pullDistance)}px)`;
      }
      return;
    }
    drag.elastic = false;
    if (panelSectionRef.current) panelSectionRef.current.style.transform = "";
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
    if (drag.elastic) {
      const section = panelSectionRef.current;
      if (section) {
        section.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
        section.style.transform = "translateY(0px)";
        if (panelElasticResetTimerRef.current !== null) window.clearTimeout(panelElasticResetTimerRef.current);
        panelElasticResetTimerRef.current = window.setTimeout(() => {
          if (section.isConnected) {
            section.style.removeProperty("transform");
            section.style.removeProperty("transition");
          }
          panelElasticResetTimerRef.current = null;
          updatePanelBackdrop();
        }, 240);
      }
      setPanelSnap(2);
      return;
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

  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main || pathname !== "/qrorder") return;
    const panelSection = panelSectionRef.current;
    let previousFlowTop: number | null = null;
    let previousInitialScroll: number | null = null;
    let initialScrollTop: number | null = null;
    let activationQueued = false;
    let activationFrame = 0;
    let disposed = false;
    let wasHidden = document.visibilityState === "hidden";
    let wasBlurred = false;
    const collapseNotices = () => {
      queueMicrotask(() => {
        if (!disposed) setExpandedNoticeIds(previous => previous.size ? new Set<string>() : previous);
      });
    };
    const activate = () => {
      // Notice activation is independent from the pending title-alignment frame.
      collapseNotices();
      if (activationQueued || activationFrame) return;
      if (panelGeometryFrameRef.current !== null) {
        window.cancelAnimationFrame(panelGeometryFrameRef.current);
        panelGeometryFrameRef.current = null;
      }
      activationQueued = true;
      // Queue after the current commit or webtoon close handlers, before painting the new position.
      queueMicrotask(() => {
        activationQueued = false;
        if (disposed) return;
        activationFrame = window.requestAnimationFrame(() => {
          activationFrame = 0;
          if (!main.isConnected || document.visibilityState === "hidden" || initialScrollTop === null) return;
          window.scrollTo({ top: initialScrollTop, behavior: "instant" });
          panelSnapIndexRef.current = 1;
          updatePanelBackdrop();
        });
      });
    };
    const resize = () => {
      const previousPanelTop = panelSectionRef.current?.getBoundingClientRect().top ?? null;
      const scrollBeforeResize = window.scrollY;
      const titleCard = main.querySelector<HTMLElement>('[data-qr-menu-background-anchor="title"]');
      if (titleCard) {
        const cardRect = titleCard.getBoundingClientRect();
        const measuredHeight = cardRect.height;
        panelTitleHeightRef.current = measuredHeight;
      }
      const geometry = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current);
      const flowTop = geometry.baseTop + geometry.offsets[2];
      const maxPanelScroll = Math.max(0, flowTop);
      panelSpacerRef.current?.style.setProperty("height", `${flowTop}px`);
      main.style.minHeight = `${Math.max(window.visualViewport?.height ?? window.innerHeight, (window.visualViewport?.height ?? window.innerHeight) + maxPanelScroll)}px`;
      setPanelBaseTop(flowTop);
      updatePanelBackdrop();
      const heroRect = main.querySelector<HTMLElement>("[data-qr-fixed-hero]")?.getBoundingClientRect();
      const sectionRect = panelSectionRef.current?.getBoundingClientRect();
      const centeredScrollTop = heroRect && sectionRect
        ? qrTitleInitialDocumentScroll(window.scrollY, heroRect.top, heroRect.height, sectionRect.top, panelTitleHeightRef.current)
        : null;
      initialScrollTop = Math.min(maxPanelScroll, centeredScrollTop ?? qrPanelDocumentScrollTop(geometry, 1));
      const wasAtInitial = previousInitialScroll !== null && Math.abs(scrollBeforeResize - previousInitialScroll) < 2;
      const flowChanged = previousFlowTop !== null && Math.abs(previousFlowTop - flowTop) >= 1;
      previousFlowTop = flowTop;
      previousInitialScroll = centeredScrollTop;
      if (!flowChanged || activationQueued || activationFrame) return;
      if (panelGeometryFrameRef.current !== null) window.cancelAnimationFrame(panelGeometryFrameRef.current);
      panelGeometryFrameRef.current = window.requestAnimationFrame(() => {
        panelGeometryFrameRef.current = null;
        if (Math.abs(window.scrollY - scrollBeforeResize) > 1) return;
        const targetScrollTop = wasAtInitial && centeredScrollTop !== null ? centeredScrollTop : previousPanelTop !== null
          ? flowTop - previousPanelTop
          : qrPanelDocumentScrollTop(geometry, titleData.photos.length > 0 ? 2 : 1);
        window.scrollTo(0, Math.max(0, targetScrollTop));
      });
    };
    const updateSnapIndex = () => {
      updatePanelBackdrop();
      const panelTop = panelSectionRef.current?.getBoundingClientRect().top;
      if (panelTop === undefined || panelTop === null) return;
      const geometry = readOrderPanelGeometry(titleData.photos.length > 0, panelTitleHeightRef.current);
      const stops = geometry.offsets.map(offset => geometry.baseTop + offset);
      panelSnapIndexRef.current = stops.reduce<PanelSnapIndex>((closest, stop, index) =>
        Math.abs(stop - panelTop) < Math.abs(stops[closest] - panelTop) ? index as PanelSnapIndex : closest, 1);
    };
    const titleCard = main.querySelector<HTMLElement>('[data-qr-menu-background-anchor="title"]');
    const observer = titleCard && typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (titleCard && observer) observer.observe(titleCard);
    const hero = main.querySelector<HTMLElement>("[data-qr-fixed-hero]");
    if (hero && observer) observer.observe(hero);
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") wasHidden = true;
      else if (wasHidden) {
        wasHidden = false;
        wasBlurred = false;
        activate();
      }
    };
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) activate(); };
    // Some browsers lose window focus during an app switch without hiding the document.
    const onWindowBlur = () => { wasBlurred = true; };
    const onWindowFocus = () => {
      if (wasBlurred && document.visibilityState !== "hidden") activate();
      wasBlurred = false;
    };
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener("resize", resize);
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", updateSnapIndex, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("focus", onWindowFocus);
    activateHistoryRef.current = activate;
    resize();
    activate();
    return () => {
      disposed = true;
      if (activationFrame) window.cancelAnimationFrame(activationFrame);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
      activateHistoryRef.current = null;
      observer?.disconnect();
      visualViewport?.removeEventListener("resize", resize);
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", updateSnapIndex);
      if (panelGeometryFrameRef.current !== null) window.cancelAnimationFrame(panelGeometryFrameRef.current);
      panelGeometryFrameRef.current = null;
      if (panelElasticResetTimerRef.current !== null) window.clearTimeout(panelElasticResetTimerRef.current);
      panelElasticResetTimerRef.current = null;
      panelSection?.style.removeProperty("transform");
      panelSection?.style.removeProperty("transition");
    };
  }, [pathname, titleData.photos.length, updatePanelBackdrop]);

  useLayoutEffect(() => {
    if (requiresRescan) activateHistoryRef.current?.();
  }, [requiresRescan]);

  useEffect(() => {
    if (!titleData.photos.length) return;
    const section = panelSectionRef.current;
    if (!section) return;
    const originalTransform = section.style.transform;
    const originalTransition = section.style.transition;
    let startY: number | null = null;
    let active = false;
    const finish = () => {
      startY = null;
      if (!active) return;
      active = false;
      section.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
      section.style.transform = "translateY(0px)";
      if (panelElasticResetTimerRef.current !== null) window.clearTimeout(panelElasticResetTimerRef.current);
      panelElasticResetTimerRef.current = window.setTimeout(() => {
        section.style.transform = originalTransform;
        section.style.transition = originalTransition;
        panelElasticResetTimerRef.current = null;
        updatePanelBackdrop();
      }, 240);
    };
    const onStart = (event: TouchEvent) => {
      const target = event.target;
      if (window.scrollY > 1 || !(target instanceof Element) || target.closest("button, a, input, select, textarea, [role=button], [contenteditable=true]")) {
        startY = null;
        return;
      }
      startY = event.touches[0]?.clientY ?? null;
    };
    const onMove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY;
      if (startY === null || y === undefined || window.scrollY > 1 || y <= startY) return;
      if (y - startY < 4 && !active) return;
      active = true;
      event.preventDefault();
      if (panelElasticResetTimerRef.current !== null) window.clearTimeout(panelElasticResetTimerRef.current);
      section.style.transition = "none";
      section.style.transform = `translateY(${qrTitleElasticOffset(y - startY)}px)`;
    };
    section.addEventListener("touchstart", onStart, { passive: true });
    section.addEventListener("touchmove", onMove, { passive: false });
    section.addEventListener("touchend", finish, { passive: true });
    section.addEventListener("touchcancel", finish, { passive: true });
    return () => {
      section.removeEventListener("touchstart", onStart);
      section.removeEventListener("touchmove", onMove);
      section.removeEventListener("touchend", finish);
      section.removeEventListener("touchcancel", finish);
      if (panelElasticResetTimerRef.current !== null) window.clearTimeout(panelElasticResetTimerRef.current);
      panelElasticResetTimerRef.current = null;
      section.style.transform = originalTransform;
      section.style.transition = originalTransition;
    };
  }, [titleData.photos.length, updatePanelBackdrop]);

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
  }, []);

  useEffect(() => {
    let mounted = true;
    let inFlight = false;
    let pendingRefresh = false;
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
        if (mounted && pendingRefresh && document.visibilityState === "visible") {
          pendingRefresh = false;
          load();
        }
      });
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (inFlight) pendingRefresh = true;
      else load();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        pendingRefresh = false;
        activeController?.abort();
      } else refreshWhenVisible();
    };
    const poll = window.setInterval(load, 5000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("online", refreshWhenVisible);
    load();
    return () => {
      mounted = false;
      activeController?.abort();
      window.clearInterval(poll);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("online", refreshWhenVisible);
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
  const displaySummaryName = (item: ConfirmedSummaryItem) => {
    const matches = posItems.filter(row => item.orderItemIds.includes(row.orderItemId));
    if (!matches.length || matches.length !== item.orderItemIds.length || matches.some(row => row.menuId !== matches[0].menuId || row.itemName !== item.itemName)) return item.itemName;
    return displayOrderName(matches[0].menuId, item.itemName);
  };
  const confirmedPromotions = payload?.confirmedPromotions ?? [];
  const aggregatePromotions = mapConfirmedPromotions(visibleAggregateItems, confirmedPromotions, true);
  const manualDiscount = Math.max(0, (confirmedSummary?.discountAmount ?? 0) - confirmedPromotions.reduce((sum, item) => sum + item.amount, 0));
  const canUseOrderAction = Boolean(payload?.success && accessState === null);
  const showSummaryPanel = Boolean(payload?.canViewCurrentVisitOrders && accessState !== "PAYMENT_COMPLETED");
  const summaryPeopleLabel = locale === "ko" ? qrOrderSummaryPeopleLabel(payload?.confirmedPeople ?? null) : payload?.confirmedPeople ? qrPeopleText(locale, payload.confirmedPeople.adult, payload.confirmedPeople.child) : qrText(locale, "peopleUnknown");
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
    } catch {
      setShareError("genericError");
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
      setShareMessage("linkCopied");
    } catch {
      setShareError("linkCopyFailed");
    }
  };

  const shareInvite = async () => {
    if (!invite) return;
    if (!navigator.share) {
      await copyInvite();
      return;
    }
    try {
      await navigator.share({ title: qrText(locale, "shareOrder"), text: qrText(locale, "shareAtTable", { number: payload?.tableNo ?? "" }), url: invite.url });
      setShareMessage("linkShared");
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      await copyInvite();
    }
  };

  return <main className="isolate min-h-svh w-full overflow-x-clip bg-white text-slate-900" ref={mainRef} style={{ paddingBottom: showSummaryPanel ? `calc(${QR_BOTTOM_NAV_HEIGHT} + 80px)` : QR_BOTTOM_NAV_HEIGHT }}>
    {titleData.photos.length > 0 && <QrTitleCarousel fixedHero locale={locale} onTap={() => setPanelSnap(nextQrOrderPanelSnap(panelSnapIndexRef.current, "show-image"))} photos={titleData.photos} />}
    <div aria-hidden="true" ref={panelSpacerRef} style={{ height: panelBaseTop === null ? titleData.photos.length ? "75vw" : "62dvh" : `${panelBaseTop}px` }} />
    <section aria-label={qrText(locale, "orderHistory")} className="relative z-20 w-full" ref={panelSectionRef} data-qr-content-start>
        <div className="relative">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-0 bg-white" data-qr-history-backdrop ref={panelBackdropRef} />
          <div className="relative z-10 w-full">
            <div className="mx-auto w-full max-w-2xl" onLostPointerCapture={event => finishPanelDrag(event.nativeEvent, true)} onPointerCancel={event => finishPanelDrag(event.nativeEvent, true)}
              onPointerDown={startPanelDrag} onPointerMove={movePanelDrag} onPointerUp={event => finishPanelDrag(event.nativeEvent)}
              style={{ touchAction: "pan-y pinch-zoom" }}>
            <QrStoreTitle fixedHero historyTableNo={payload?.tableNo} locale={locale} orderHistoryHeader showOrderHistoryAiAssistant={showAiAssistant}
              historyTopContent={<QrHomeContent accordion={{ expandedIds: expandedNoticeIds, onToggle: toggleNotice }} items={homeContent.locale === locale ? homeContent.top : []} position="top" />}
              onShareTableQr={payload?.canViewOrders && accessState === null ? openShare : undefined} screenSettings={titleData.screenSettings} settings={titleData} />
            <div className="mx-auto mt-4 max-w-lg px-4 pb-4">
      {accessState === "AUTH_EXPIRED" && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{qrText(locale, "authExpired")}</p>}
      {accessState === "AUTH_REQUIRED" && <p className="mt-3 rounded-xl bg-slate-100 p-3 text-sm text-slate-700" role="status">{qrText(locale, "scanTable")}</p>}
      {accessState === "PAYMENT_COMPLETED" && <div className="mt-3 rounded-xl bg-emerald-50 p-4 text-center text-emerald-800" role="status">
        <p className="font-bold">{qrText(locale, "paymentComplete")}</p>
        <p className="mt-1 text-sm">{qrText(locale, "thankYou")}</p>
      </div>}
      {error && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{qrText(locale, "genericError")}</p>}
      {!payload && !error && accessState === null && <p className="py-5 text-center text-sm text-slate-500">{qrText(locale, "loadOrders")}</p>}
      {payload?.success && accessState === null && ownPendingRequests.length === 0 && unifiedRounds.length === 0 && <p className="py-4 text-center text-sm text-slate-500">{qrText(locale, "noOrders")}</p>}
      {payload && accessState !== "PAYMENT_COMPLETED" && ownPendingRequests.length > 0 && <section aria-label={qrText(locale, "myOrderRequests")} className="mt-3">
        {ownPendingRequests.map(request => {
          const requestItems = ownRequestItems.filter(item => Number(item.qrOrderId) === Number(request.qrOrderId));
          const discounts = payload.pendingPromotions?.[request.qrOrderId] ?? [];
          const mapped = mapQrPromotionDiscounts(requestItems.map(item => ({ menuId: Number(item.menuId), unitPrice: Number(item.unitPrice) })), discounts);
          const estimatedTotal = Math.max(0, Number(request.totalAmount) - discounts.reduce((sum, discount) => sum + discount.amount, 0));
          const peopleLabel = locale === "ko" ? qrRequestPeopleLabel(request) : qrPeopleText(locale, request.visitorAdultCount, request.visitorChildCount);
          return <div key={request.qrOrderId}><article className="py-2">
          <div className="-mx-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[10px] bg-[#DFE8F2] px-2.5 py-1.5">
            <h2 className="shrink-0 whitespace-nowrap text-sm font-bold">{qrText(locale, "orderRequest")} (<time className="font-normal text-slate-500" dateTime={request.orderedAt}>{orderTime(request.orderedAt)}</time>)</h2>
            <span className={`min-w-[3.5rem] flex-1 text-center text-xs font-semibold ${request.status === "PENDING" ? "text-amber-700" : "text-red-600"}`}>
              {qrText(locale, request.status === "PENDING" ? "pending" : request.status === "REJECTED" ? "rejected" : "requestCancelled")}
            </span>
            <strong className="ml-auto shrink-0 whitespace-nowrap text-right text-sm tabular-nums">{amountNumber(estimatedTotal)}{peopleLabel && <small className="ml-0.5 text-xs font-medium">{peopleLabel}</small>}</strong>
          </div>
          {request.note && request.status === "REJECTED" && <p className="mt-1 text-xs text-red-600">{request.note}</p>}
          <ul className="mt-1 divide-y divide-slate-100">{requestItems.map((item, index) =>
            <li className="grid grid-cols-[minmax(0,1fr)_3rem_5.5rem] items-center gap-x-2 py-1 text-sm" key={item.qrOrderItemId}>
              <span className="min-w-0 break-words">{displayOrderName(item.menuId, item.itemName)}{mapped.byLine.get(index)?.map(discount => <small className="block text-red-700" key={discount.promotionId}>{resolvePromotionName(discount, locale)}</small>)}</span>
              <span className="whitespace-nowrap text-center font-semibold tabular-nums">× {item.qty}</span>
              <span className="whitespace-nowrap text-right tabular-nums">{won(item.totalAmount)}{mapped.byLine.get(index)?.map(discount => <small className="block text-red-700" key={discount.promotionId}>− {won(discount.amount)}</small>)}</span>
            </li>)}</ul>
          {mapped.unassigned.map(discount => <p className="flex justify-between text-xs text-red-700" key={discount.promotionId}><span>{resolvePromotionName(discount, locale)}</span><span>− {won(discount.amount)}</span></p>)}
        </article><QrSectionDivider fullWidth /></div>; })}
      </section>}
      {payload?.canViewCurrentVisitOrders && accessState !== "PAYMENT_COMPLETED" && <section aria-label={qrText(locale, "orderHistory")} className="mt-3">
        {unifiedRounds.length > 0 ? unifiedRounds.map(round => {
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
                  <span className={`min-w-0 break-words font-medium ${item.effectiveQty <= 0 ? "text-slate-400 line-through" : ""}`}>{displayOrderName(item.menuId, item.itemName)}</span>
                  {discounts.map((discount, index) => <span className="text-xs text-red-700" key={index}>{resolvePromotionName(discount, locale)}</span>)}
                </div>
                {item.effectiveQty > 0 ? <span className="whitespace-nowrap text-center font-semibold tabular-nums">× {item.effectiveQty}</span>
                  : <span className="text-center text-xs text-slate-400">{qrText(locale, "cancel")}</span>}
                <span className={`whitespace-nowrap text-right tabular-nums ${item.effectiveQty <= 0 ? "text-slate-400" : ""}`}><strong>{won(item.effectiveTotalAmount)}</strong>{discounts.map((discount, index) => <small className="block text-red-700" key={index}>− {won(discount.amount)}</small>)}</span>
              </div>
              {(round.source === "POS" || acceptedPosOrder) && item.showCookingProgress && item.effectiveQty > 0 && progress && <QrCookingProgressLine kdsKind={item.kdsKind} progress={progress} />}
            </li>;
          };
          return <div key={`${round.source}-${round.source === "QR" ? round.order.qrOrderId : round.order.orderId}`}>
            <article className="py-2">
              <div className="-mx-1 flex items-center gap-2 rounded-[10px] bg-[#DFE8F2] px-3 py-1.5">
                <h2 className="shrink-0 font-bold">{qrText(locale, "orderRecord")} (<time className="font-normal text-slate-500" dateTime={acceptedAt}>{orderTime(acceptedAt)}</time>)</h2>
                {round.source === "QR" ? <>
                  <span className={`min-w-0 flex-1 break-words text-center text-xs font-semibold leading-tight ${round.order.status === "PENDING" ? "text-amber-700" : round.order.status === "ACCEPTED" ? "text-blue-700" : round.order.status === "REJECTED" ? "text-red-600" : "text-slate-500"}`}>
                    {qrText(locale, orderStatus === "CANCELLED" ? "orderCancelled" : orderStatus === "COMPLETED" ? "paymentDone" : round.order.status === "PENDING" ? "pending" : round.order.status === "REJECTED" ? "rejected" : "accepted")}
                  </span>
                  <strong className="shrink-0 whitespace-nowrap text-sm tabular-nums">{won(Math.max(0, Number(roundAmount) - roundDiscount))}</strong>
                </> : <>
                  <span className="min-w-0 flex-1 break-words text-center text-xs font-semibold leading-tight">
                    <span className="text-blue-700">POS</span>
                    {round.order.status === "CANCELLED" && <span className="text-slate-500"> · {qrText(locale, "orderCancelled")}</span>}
                    {round.order.status === "COMPLETED" && <span className="text-slate-500"> · {qrText(locale, "paymentDone")}</span>}
                  </span>
                  <strong className="shrink-0 whitespace-nowrap text-sm tabular-nums">{won(Math.max(0, Number(roundAmount) - roundDiscount))}</strong>
                </>}
              </div>
              <ul className="mt-1 divide-y divide-slate-200">{roundItems.map(renderPosItem)}</ul>
              {roundMapped.unassigned.map((discount, position) => <div className="flex justify-between text-xs text-red-700" key={position}><span>{resolvePromotionName(discount, locale)}</span><span>− {won(discount.amount)}</span></div>)}
            </article>
            <QrSectionDivider fullWidth />
          </div>;
        }) : null}
      </section>}
            </div>
            <div data-qr-history-bottom-content>
              <QrHomeContent items={homeContent.locale === locale ? homeContent.bottom : []} position="bottom" />
              <QrWebtoonSection showHistoryCards={false} storeName={titleData.storeName} onReturnHome={onWebtoonHome} />
            </div>
            </div>
          </div>
        </div>
    </section>

    {showSummaryPanel && <QrOrderSummaryPanel amount={summaryAmount} peopleLabel={summaryPeopleLabel} footer={<footer className="shrink-0 border-t border-[#E1E5E3] bg-[#F7F8F7] px-4 py-2">
      {confirmedSummary && <div className="flex items-center justify-between gap-3 py-1 text-base leading-5 font-bold text-[#414D4A]">
        <span>{qrText(locale, "total")}</span><span className="flex items-baseline gap-2 whitespace-nowrap tabular-nums">{confirmedSummary.discountAmount > 0 && <span className="text-sm font-normal text-slate-500 line-through">{won(confirmedSummary.grossAmount)}</span>}<strong>{won(confirmedSummary.totalAmount)}</strong></span>
      </div>}
      {manualDiscount > 0 && <div className="flex items-center justify-between gap-3 py-1 text-sm text-red-600">
        <span>{qrText(locale, "discount")}</span><strong className="shrink-0 tabular-nums">− {won(manualDiscount)}</strong>
      </div>}
      {confirmedSummary && confirmedSummary.prepaidAmount > 0 && <div className="flex items-center justify-between gap-3 py-1 text-sm text-[#414D4A]">
        <span>{qrText(locale, "prepaid")}</span><strong className="shrink-0 tabular-nums">− {won(confirmedSummary.prepaidAmount)}</strong>
      </div>}
    </footer>}>
      {visibleAggregateItems.length > 0 ? <ul className="divide-y divide-[#E1E5E3]">{visibleAggregateItems.map((item, index) => <li className="py-2" key={item.menuId}>
        <div className="grid grid-cols-[minmax(0,1fr)_3rem_5.5rem] items-center gap-x-2">
          <div className="flex min-w-0 flex-col">
            <span className="min-w-0 break-words font-medium">{displaySummaryName(item)}</span>
            {item.optionLabel && <span className="min-w-0 break-words text-xs text-slate-500">{item.optionLabel}</span>}
            {aggregatePromotions.byRow.get(index)?.map((discount, position) => <span className="text-xs text-red-700" key={position}>{resolvePromotionName(discount, locale)}</span>)}
          </div>
          <span className="whitespace-nowrap text-center font-semibold tabular-nums">× {item.qty}</span>
          <span className="whitespace-nowrap text-right tabular-nums"><strong>{won(item.totalAmount)}</strong>{aggregatePromotions.byRow.get(index)?.map((discount, position) => <small className="block text-red-700" key={position}>− {won(discount.amount)}</small>)}</span>
        </div>
      </li>)}</ul> : <p className="py-3 text-center text-sm text-slate-500">{qrText(locale, "noConfirmed")}</p>}
      {aggregatePromotions.unassigned.map((discount, index) => <div className="flex justify-between border-t border-[#E1E5E3] py-2 text-xs text-red-700" key={index}><span>{resolvePromotionName(discount, locale)}</span><span>− {won(discount.amount)}</span></div>)}
    </QrOrderSummaryPanel>}

    <QrBottomNavigation fanDisabled={!canUseOrderAction} orderDisabled={!canUseOrderAction} />

    {shareOpen && <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" onClick={() => setShareOpen(false)}>
      <section aria-labelledby="qr-share-title" aria-modal="true" className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl" onClick={event => event.stopPropagation()} role="dialog">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold" id="qr-share-title">{qrText(locale, "shareOrder")}</h2>
          <button aria-label={qrText(locale, "close")} className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-100 text-xl" onClick={() => setShareOpen(false)} type="button">×</button>
        </div>
        <p className="mt-1 text-sm text-slate-600">{qrText(locale, "shareQrHelp")}</p>
        <p className="mt-3 text-center text-sm font-bold text-slate-700">{payload?.tableNo ? qrText(locale, "tableLabel", { number:payload.tableNo }) : qrText(locale, "tableChecking")}</p>
        {shareBusy && <p className="py-8 text-center text-sm text-slate-500">{qrText(locale, "qrPreparing")}</p>}
        {shareError && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{qrText(locale, shareError)}</p>}
        {invite && !inviteIsValid && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-center text-sm text-amber-800">{qrText(locale, "shareExpired")}</p>}
        {invite && inviteIsValid && <>
          <Image alt={qrText(locale, "shareQrImage")} className="mx-auto mt-3 size-64 max-w-full object-contain" height={280} src={invite.qrData} unoptimized width={280} />
          <p className="break-all rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{invite.url}</p>
          <p className="mt-1 text-center text-xs text-slate-500">{qrText(locale, "shareExpiry", { time:dateTime(invite.expiresAt) })}</p>
          {shareMessage && <p aria-live="polite" className="mt-2 text-center text-sm font-semibold text-emerald-700">{qrText(locale, shareMessage)}</p>}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button className="min-h-12 rounded-xl bg-blue-700 px-3 text-sm font-bold text-white" onClick={() => void shareInvite()} type="button">{qrText(locale, "share")}</button>
            <button className="min-h-12 rounded-xl border border-blue-200 bg-white px-3 text-sm font-bold text-blue-700" onClick={() => void copyInvite()} type="button">{qrText(locale, "copyLink")}</button>
          </div>
        </>}
        <button className="mt-2 min-h-11 w-full rounded-xl bg-slate-100 font-bold text-slate-700" onClick={() => setShareOpen(false)} type="button">{qrText(locale, "close")}</button>
      </section>
    </div>}
  </main>;
}
