"use client";
import { readJsonResponse } from "@/lib/api-response";
import type { readSessionPromotionSummary } from "@/lib/promotion-store";
import { useEffect, useRef, useState } from "react";
import PinAuthPanel from "@/components/PinAuthPanel";
import PinKeypad from "@/components/PinKeypad";
import PinInput from "@/components/PinInput";
import { formatMoney } from "@/lib/format-money";
import { salePlaceLabel } from "@/lib/sale-place-label";
import type { TableFinancials } from "@/lib/table-session-financials";
import { posPromotionDiscountRows } from "@/lib/pos-promotion-discount-labels";
import { buildPartyOrderRows, type SummaryRow } from "@/lib/pos-order-summary-rows";
import { buildOrderSummaryRows } from "@/lib/pos-order-summary-rows";
import { getMenuChoice, type MenuChoiceModifier } from "@/lib/menu-choice-selection";
import { spicyChoiceKey } from "@/lib/pos-pot-spiciness";
import PaymentModal from "./PaymentModal";
import PartyCustomerControl from "./PartyCustomerControl";
import CustomerSelectDialog, { type SelectedCustomer } from "./CustomerSelectDialog";
import PosSubHeader from "./PosSubHeader";
import OrderTableInfoHeader from "./OrderTableInfoHeader";
import OrderSummaryRows from "./OrderSummaryRows";
import PosKitchenAlertPanel from "./PosKitchenAlertPanel";
import MeasuredMenuLabel from "./MeasuredMenuLabel";
import type { PendingCartComponent, PendingCartItem } from "@/lib/pos-pending-cart";
import PendingCartRows from "./PendingCartRows";
import { ORDER_INFO_STYLES } from "./order-info-styles";
import { parsePosCartPromotion, posCartPromotionRequest, type PosCartPromotion } from "@/lib/pos-cart-promotion-model";
import { combinePosDiscountLines, posConfirmedPromotionDisplay } from "@/lib/pos-confirmed-promotion-display";
import { nextPosCancelQuantity } from "@/lib/pos-cancel-quantity";
type SessionDiscount = {
  sessionId: number;
  discountType: "SNS_REVIEW" | "AMOUNT" | "PERCENT";
  label: string;
  discountAmount: string;
  discountRate: number | null;
};
type Table = {
  tableId: number;
  sessionKind?: "DINE_IN" | "TAKEOUT_WALK_IN" | "TAKEOUT_PHONE";
  sessionId: number | null;
  groupId: number | null;
  tableNo: string;
  tableName: string | null;
  personCount: number | null;
  babyCount: number | null;
  openedAt: string | null;
  prepaidAmount: number;
  paymentTotal: number;
};
type DetailItem = {
  orderItemId: number;
  status: string;
  menuId: number;
  parentOrderItemId: number | null;
  itemType: "NORMAL" | "COMPONENT" | "SERVICE";
  itemName: string;
  qty: number;
  unitPrice: string;
  discountAmount: string;
  totalAmount: string;
  cancelledQty: number;
  effectiveQty: number;
  options: Array<{
    orderItemId: number;
    modifierOptionId: number | null;
    optionName: string;
    qty: number;
    unitPrice: string;
    independentQty?: boolean;
  }>;
  cancellations: Array<{
    cancellationId: number;
    cancelledQty: number;
    cancellationReason: string;
    cancelledAt: string;
  }>;
};
type OrderDetail = {
  orderId: number;
  sessionId: number;
  orderedAt: string;
  status: string;
  items: DetailItem[];
};
type Tab = "summary" | "pending" | "detail" | "kitchen";
type Draft = Record<
  number,
  { checked: boolean; keep: number; touched: boolean }
>;
type CancelState = {
  key: string;
  mode: boolean;
  draft: Draft;
  confirm: boolean;
  reauth: boolean;
  reason: string;
  detail: string;
  staffCode: string;
  pin: string;
  busy: boolean;
  error: string;
  pinError: boolean;
};
const styles: Record<Tab, { bg: string; color: string; tint: string }> = {
  pending: { bg: "bg-[#7C3AED]", color: "#7C3AED", tint: "#F5F3FF" },
  summary: ORDER_INFO_STYLES.summary,
  detail: { bg: "bg-[#EA580C]", color: "#EA580C", tint: "#FFF9F4" },
  kitchen: { bg: "bg-[#2563EB]", color: "#2563EB", tint: "#EFF6FF" },
};
const detailOrangeTheme = {
  border: "border-[#FED7AA]",
  text: "text-[#EA580C]",
  deepText: "text-[#C2410C]",
  selected: "border-[#FED7AA] bg-[#FFF9F4] text-[#C2410C]",
};
const cancelActionButtonClass = "bg-[#B91C1C] text-white hover:bg-[#991B1B] active:bg-[#991B1B] disabled:bg-[#FECACA] disabled:text-[#B91C1C]";
const cancelModeExecuteButtonClass = "bg-[#B91C1C] text-white transition-colors hover:bg-[#B91C1C] active:bg-[#B91C1C] disabled:cursor-not-allowed disabled:bg-[#B91C1C] disabled:text-white disabled:opacity-100";
const cancelModeEntryButtonClass = "border border-[#FECACA] bg-[#FFF1F2] text-[#DC2626] transition-colors hover:bg-[#FFE4E6] active:bg-[#FECDD3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] disabled:cursor-not-allowed disabled:opacity-50";
const tabs: [Tab, string][] = [
  ["pending", "장바구니"],
  ["summary", "주문합계"],
  ["detail", "주문상세"],
  ["kitchen", "주방알림"],
];
const reasons = [
  "고객 요청",
  "주문 실수",
  "조리 불량",
  "이물질",
  "클레임",
  "기타",
];
const cancelDetailGridStyle = { gridTemplateColumns: "minmax(0, 1fr) 75px 40px 44px 96px" };
const money = (n: number) => formatMoney(n);
const time = (d: string) =>
  new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(d));
const empty = (key: string): CancelState => ({
  key,
  mode: false,
  draft: {},
  confirm: false,
  reauth: false,
  reason: "고객 요청",
  detail: "",
  staffCode: "",
  pin: "",
  busy: false,
  error: "",
  pinError: false,
});
export default function OrderSummaryPanel({
  selected,
  customerSelectOpen,
  setCustomerSelectOpen,
  items,
  total,
  cart,
  cartTotal,
  tab,
  setTab,
  submitCart,
  clearCart,
  adjustCartItem,
  adjustCartComponent,
  submitting,
  submitError,
  orderDetails,
  workspaceResetVersion,
  selectionVersion,
  onBlockingUiChange,
  onCancellationSuccess,
  onPaymentCompleted,
  onCashPaymentRegistered,
  onBusinessOpeningRequired,
  onPrintReceipt,
  receiptPrinting,
  party,
  physicalSessionIds,
  sessionTableNos,
  discounts,
  menuModifiers,
  potMenuIds,
  onCustomerSelectionChanged,
  onOptionSaved,
  receiptDraftMode = false,
  onReceiptDraftPrint,
  receiptDraftPaymentMethod,
  onReceiptDraftPaymentMethodChange,
}: {
  selected: Table | null;
  customerSelectOpen: boolean;
  setCustomerSelectOpen: (open: boolean) => void;
  items: SummaryRow[];
  total: number;
  cart: PendingCartItem[];
  cartTotal: number;
  tab: Tab;
  setTab: (t: Tab) => void;
  submitCart: () => void;
  clearCart: () => void;
  adjustCartItem: (i: PendingCartItem, d: number) => void;
  adjustCartComponent: (parent: PendingCartItem, component: PendingCartComponent, d: number) => void;
  submitting: boolean;
  submitError: string;
  orderDetails: OrderDetail[];
  workspaceResetVersion: number;
  selectionVersion: number;
  onBlockingUiChange: (open: boolean) => void;
  onCancellationSuccess: () => void;
  onPaymentCompleted: () => void;
  onCashPaymentRegistered: () => void;
  onBusinessOpeningRequired: (retry: () => void) => boolean | void;
  onPrintReceipt: (checkoutId?: number, isReprint?: boolean) => Promise<void>;
  receiptPrinting: boolean;
  party: {
    sessionIds: number[];
    tableNos: string[];
    totals: { adult: number; baby: number };
    financials: TableFinancials;
  } | null;
  physicalSessionIds: number[];
  sessionTableNos: Record<number, string>;
  discounts: SessionDiscount[];
  menuModifiers: Array<MenuChoiceModifier & { menuId: number; priceDelta: string }>;
  potMenuIds: number[];
  onCustomerSelectionChanged: (sessionIds: number[], customerName: string | null, customerId: number | null) => void;
  onOptionSaved: (sessionId: number, optionName: string, orderItemId: number) => void;
  receiptDraftMode?: boolean;
  onReceiptDraftPrint?: () => void;
  receiptDraftPaymentMethod?: "CASH" | "CARD";
  onReceiptDraftPaymentMethodChange?: (method: "CASH" | "CARD") => void;
}) {
  type SpicyOverride = { optionId: number; optionName: string; groupId: number; previousOptionId: number | null };
  type PromotionSummary = Awaited<ReturnType<typeof readSessionPromotionSummary>>;
  const promotionSessionId = receiptDraftMode ? null : selected?.sessionId ?? null;
  const [promotion, setPromotion] = useState<PromotionSummary | null>(null);
  const promotionOrderVersion = orderDetails.filter(order => order.sessionId === promotionSessionId)
    .flatMap(order => order.items.map(item => [order.orderId, item.orderItemId, item.effectiveQty])).join("|");
  useEffect(() => {
    if (promotionSessionId === null) return;
    const controller = new AbortController();
    void fetch(`/api/table-sessions/${promotionSessionId}/orders`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const data = await readJsonResponse(response, response.url, "행사 계산") as { promotion?: PromotionSummary };
        if (!controller.signal.aborted) setPromotion(response.ok ? data.promotion ?? null : null);
      }).catch(() => { if (!controller.signal.aborted) setPromotion(null); });
    return () => controller.abort();
  }, [promotionSessionId, promotionOrderVersion, selectionVersion]);
  const currentPromotion = promotion?.sessionId === promotionSessionId ? promotion : null;
  const [cartPromotion, setCartPromotion] = useState<{ key: string; result: PosCartPromotion | null }>({ key: "", result: null });
  const [cartPromotionRefresh, setCartPromotionRefresh] = useState(0);
  const cartRequest = selected && cart.length && !receiptDraftMode
    ? JSON.stringify(posCartPromotionRequest(selected.tableId, selected.sessionId, cart)) : "";
  const cartPromotionKey = cartRequest ? JSON.stringify([cartRequest, selectionVersion, promotionOrderVersion,
    currentPromotion?.rules ?? null, cartPromotionRefresh]) : "";
  useEffect(() => {
    if (!cartRequest) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/pos/promotion-preview", { method: "POST", cache: "no-store",
          headers: { "Content-Type": "application/json" }, body: cartRequest, signal: controller.signal });
        const value = await readJsonResponse(response, response.url, "POS 예상 할인");
        const count = (JSON.parse(cartRequest) as { items: unknown[] }).items.length;
        const result = response.ok ? parsePosCartPromotion(value, count) : null;
        if (!result) throw new Error("POS 예상 할인 응답을 확인할 수 없습니다.");
        if (!controller.signal.aborted) setCartPromotion({ key: cartPromotionKey, result });
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("POS promotion preview failed", error);
          setCartPromotion({ key: cartPromotionKey, result: null });
        }
      }
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      setCartPromotion(current => current.key === cartPromotionKey ? { key: "", result: null } : current);
    };
  }, [cartRequest, cartPromotionKey]);
  useEffect(() => {
    if (!cartRequest) return;
    const timer = window.setInterval(() => setCartPromotionRefresh(value => value + 1), 60_000);
    return () => window.clearInterval(timer);
  }, [cartRequest]);
  const activeCartPromotion = cartPromotionKey && cartPromotion.key === cartPromotionKey ? cartPromotion.result : null;
  const cartPromotionStatus = !cartPromotionKey ? null : cartPromotion.key !== cartPromotionKey ? "loading" : cartPromotion.result ? "ready" : "failed";
  const partyPromotionOrderVersion = orderDetails.filter(order => party?.sessionIds.includes(order.sessionId))
    .flatMap(order => order.items.map(item => [order.orderId, item.orderItemId, item.effectiveQty])).join("|");
  const [partyPromotionState, setPartyPromotionState] = useState<{ key: string; rows: ReturnType<typeof posPromotionDiscountRows> }>({ key: "", rows: [] });
  const partyPromotionSessionIds = party?.sessionIds ?? [];
  const partyPromotionSessionKey = partyPromotionSessionIds.join(",");
  useEffect(() => {
    if (!partyPromotionSessionKey) return;
    const controller = new AbortController();
    const sessionIds = partyPromotionSessionKey.split(",").map(Number);
    void Promise.all(sessionIds.map(async sessionId => {
      const response = await fetch(`/api/table-sessions/${sessionId}/orders`, {
        cache: "no-store", signal: controller.signal,
      });
      const data = await readJsonResponse(response, response.url, "일행 행사 조회") as { promotion?: PromotionSummary };
      return response.ok && data.promotion?.sessionId === sessionId ? data.promotion.rules : [];
    })).then(ruleGroups => {
      if (!controller.signal.aborted) setPartyPromotionState({
        key: partyPromotionSessionKey,
        rows: posPromotionDiscountRows(ruleGroups.flat()),
      });
    }).catch(() => {
      if (!controller.signal.aborted) setPartyPromotionState({ key: partyPromotionSessionKey, rows: [] });
    });
    return () => controller.abort();
  }, [partyPromotionSessionKey, partyPromotionOrderVersion, selectionVersion]);
  const partyPromotionRows = partyPromotionState.key === partyPromotionSessionKey ? partyPromotionState.rows : [];
  const [spicyOverrides, setSpicyOverrides] = useState<Record<number, SpicyOverride>>({});
  const [spicyEdit, setSpicyEdit] = useState<{
    sourceOrderItemId: number; sessionId: number; selectionKey: string; title: string;
    choices: Array<MenuChoiceModifier & { menuId: number; priceDelta: string }>;
    selectedId: number;
  } | null>(null);
  const [spicyBusy, setSpicyBusy] = useState(false);
  const [spicyError, setSpicyError] = useState<{ key: string; message: string } | null>(null);
  const [cartClearedToastId, setCartClearedToastId] = useState<number | null>(null);
  const cartClearLockRef = useRef(false);
  const cartClearedToastCounterRef = useRef(0);
  const cartSignature = JSON.stringify(cart);
  useEffect(() => {
    if (cartClearedToastId === null) return;
    const timer = window.setTimeout(() => setCartClearedToastId(null), 2000);
    return () => window.clearTimeout(timer);
  }, [cartClearedToastId]);
  const requestClearCart = () => {
    if (!selected || !cart.length || submitting || cartClearLockRef.current) return;
    const target = { selectionVersion, tableId: selected.tableId, sessionId: selected.sessionId, cartSignature };
    if (target.selectionVersion !== selectionVersion || target.tableId !== selected.tableId ||
      target.sessionId !== selected.sessionId || target.cartSignature !== JSON.stringify(cart)) return;
    cartClearLockRef.current = true;
    try {
      clearCart();
      setCartClearedToastId(++cartClearedToastCounterRef.current);
    } finally {
      cartClearLockRef.current = false;
    }
  };
  const displayOrderDetails = orderDetails.map(order => ({ ...order, items: order.items.map(item => {
    const override = spicyOverrides[item.orderItemId];
    if (!override || !item.options.some(option => option.modifierOptionId === override.previousOptionId)) return item;
    return { ...item, options: item.options.map(option => {
      const configured = menuModifiers.find(choice => choice.menuId === item.menuId && choice.modifierOptionId === option.modifierOptionId);
      return configured?.modifierGroupId === override.groupId
        ? { ...option, modifierOptionId: override.optionId, optionName: override.optionName } : option;
    }) };
  }) }));
  const sessionId = selected?.sessionId ?? null,
    key = `${workspaceResetVersion}:${selectionVersion}:${sessionId ?? "none"}:${tab}`,
    [state, setState] = useState<CancelState>(() => empty(key));
  const c = state.key === key ? state : empty(key);
  const activeSpicyEdit = spicyEdit?.selectionKey === key ? spicyEdit : null;
  const details =
    sessionId === null
      ? []
      : displayOrderDetails
          .filter((o) => o.sessionId === sessionId)
          .slice()
          .sort((a, b) => a.orderId - b.orderId);
  const partySourceDetails = orderDetails
    .filter(order => party?.sessionIds.includes(order.sessionId) && order.sessionId !== sessionId)
    .slice()
    .sort((a, b) => a.orderId - b.orderId);
  const editableOrders = [...details, ...partySourceDetails].filter(order => order.status === "OPEN" || order.status === "ACCEPTED");
  const editableItems = editableOrders.flatMap(order => order.items.filter(item =>
    item.status !== "CANCELLED" && (item.parentOrderItemId === null ||
      order.items.some(parent => parent.orderItemId === item.parentOrderItemId && parent.status !== "CANCELLED")),
  ));
  const isFreeComponent = (item: DetailItem) => item.itemType === "COMPONENT" && item.parentOrderItemId !== null && Number(item.unitPrice) === 0 && item.cancelledQty === 0;
  const cancelables = editableItems.filter(item => item.effectiveQty > 0 && !isFreeComponent(item));
  const freeComponents = editableItems.filter(isFreeComponent);
  const draft = (i: DetailItem) => {
    const current = c.draft[i.orderItemId] ?? {
      checked: false,
      keep: i.effectiveQty,
      touched: false,
    };
    return {
      ...current,
      keep: isFreeComponent(i)
        ? Math.min(i.qty, Math.max(0, current.keep))
        : Math.min(i.effectiveQty, Math.max(0, current.keep)),
    };
  };
  const chosen = cancelables
    .map((i) => {
      const d = draft(i);
      return { i, d, qty: i.effectiveQty - d.keep };
    })
    .filter((x) => x.d.checked && x.qty > 0);
  const componentChanges = freeComponents
    .map(i => ({ i, quantity: draft(i).keep }))
    .filter(x => draft(x.i).checked && x.quantity !== x.i.effectiveQty);
  const isFullOrderCancellation =
    cancelables.length > 0 &&
    cancelables.every((item) =>
      chosen.some(
        (value) =>
          value.i.orderItemId === item.orderItemId &&
          value.qty === item.effectiveQty,
      ),
    );
  const amount = chosen.reduce((s, x) => s + (x.i.itemType === "SERVICE" ? 0 : x.qty * Number(x.i.unitPrice)), 0);
  void isFullOrderCancellation;
  const [now, setNow] = useState(0);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [customersByScope, setCustomersByScope] = useState<Record<string, SelectedCustomer | null>>({});
  const customerScopeKey = selected?.sessionId ? selected.groupId !== null ? `group:${selected.groupId}` : `session:${selected.sessionId}` : null;
  const selectedCustomer = customerScopeKey === null ? null : customersByScope[customerScopeKey] ?? null;
  const selectCustomer = (customer: SelectedCustomer | null) => {
    if (customerScopeKey !== null) {
      setCustomersByScope(current => ({ ...current, [customerScopeKey]: customer }));
      onCustomerSelectionChanged(physicalSessionIds, customer?.name ?? null, customer?.customerId ?? null);
    }
  };
  const partyCustomerKey = selected?.sessionId && selected.groupId !== null && party?.tableNos.length ? `${selected.groupId}:${selected.sessionId}` : null;
  const [openPartyCustomerKey, setOpenPartyCustomerKey] = useState<string | null>(null);
  const blockingUiOpen = (openPartyCustomerKey !== null && openPartyCustomerKey === partyCustomerKey) || paymentOpen || customerSelectOpen || c.confirm || c.reauth || activeSpicyEdit !== null;
  useEffect(() => {
    onBlockingUiChange(blockingUiOpen);
  }, [blockingUiOpen, onBlockingUiChange]);
  const spicyEditSource = (row: SummaryRow) => {
    if (spicyBusy || sessionId === null) return null;
    const tableRows = buildOrderSummaryRows(details.flatMap(order =>
      order.items.map(item => ({ ...item, orderId: order.orderId }))));
    const tableRow = tableRows.find(candidate => candidate.rowKey === row.rowKey);
    if (!tableRow) return null;
    const source = details.flatMap(order => order.items.map(item => ({ item, order })))
      .find(entry => entry.item.orderItemId === tableRow.orderSequence.orderItemId);
    if (!source || !["OPEN", "ACCEPTED"].includes(source.order.status) ||
      source.item.status === "CANCELLED" || !potMenuIds.includes(source.item.menuId)) return null;
    const choice = getMenuChoice(menuModifiers.filter(option => option.menuId === source.item.menuId));
    if (!choice.options.length || !(choice.title === "매운맛" || choice.options.some(option => /^\s*\d+\s*[.번)].*(?:매운맛|순한맛|안매움)/.test(option.optionName)))) return null;
    const current = source.item.options.find(option => choice.options.some(candidate => candidate.modifierOptionId === option.modifierOptionId));
    if (!current?.modifierOptionId) return null;
    return { source, choice, current };
  };
  const openSpicyEdit = async (row: SummaryRow) => {
    const found = spicyEditSource(row);
    if (!found || sessionId === null) return;
    const { source, choice, current } = found;
    const requestKey = key;
    setSpicyError(null);
    setSpicyBusy(true);
    try {
      const response = await fetch(`/api/table-sessions/${sessionId}/spiciness?sourceOrderItemId=${source.item.orderItemId}`, { cache: "no-store" });
      const result = await readJsonResponse(response, response.url, "API request") as { success?: boolean; message?: string };
      if (!response.ok || !result.success) throw new Error(result.message ?? "매운맛 변경 가능 여부를 확인하지 못했습니다.");
      setSpicyEdit({ sourceOrderItemId: source.item.orderItemId, sessionId, selectionKey: requestKey,
        title: choice.title.trim() || "옵션 변경", choices: choice.options, selectedId: current.modifierOptionId! });
    } catch (error) {
      setSpicyError({ key: requestKey, message: error instanceof Error ? error.message : "매운맛 변경 가능 여부를 확인하지 못했습니다." });
    } finally { setSpicyBusy(false); }
  };
  const selectSpicy = async (selectedOption: MenuChoiceModifier & { menuId: number; priceDelta: string }) => {
    const edit = activeSpicyEdit;
    if (!edit || spicyBusy) return;
    const requestKey = key;
    setSpicyEdit(null);
    if (selectedOption.modifierOptionId === edit.selectedId) return;
    const previous = spicyOverrides;
    const stage = spicyChoiceKey(selectedOption.optionName);
    const projected = { ...previous };
    for (const order of details) {
      if (order.sessionId !== edit.sessionId || !["OPEN", "ACCEPTED"].includes(order.status)) continue;
      for (const item of order.items) {
        if (!potMenuIds.includes(item.menuId) || item.status === "CANCELLED" || item.status === "READY" || item.status === "SERVED") continue;
        const choice = getMenuChoice(menuModifiers.filter(option => option.menuId === item.menuId));
        const current = item.options.find(option => choice.options.some(candidate => candidate.modifierOptionId === option.modifierOptionId));
        const next = choice.options.find(option => spicyChoiceKey(option.optionName) === stage);
        if (current && next) projected[item.orderItemId] = { optionId: next.modifierOptionId,
          optionName: next.optionName, groupId: next.modifierGroupId,
          previousOptionId: previous[item.orderItemId]?.previousOptionId ?? current.modifierOptionId };
      }
    }
    setSpicyOverrides(projected);
    setSpicyBusy(true);
    setSpicyError(null);
    try {
      const response = await fetch(`/api/table-sessions/${edit.sessionId}/spiciness`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceOrderItemId: edit.sourceOrderItemId, modifierOptionId: selectedOption.modifierOptionId }),
      });
      const result = await readJsonResponse(response, response.url, "API request") as { success?: boolean; message?: string;
        changes?: Array<{ itemId: number; optionId: number; optionName: string }> };
      if (!response.ok || !result.success) throw new Error(result.message ?? "매운맛을 변경하지 못했습니다.");
      const confirmed = { ...previous };
      for (const change of result.changes ?? []) {
        const configured = menuModifiers.find(option => option.modifierOptionId === change.optionId);
        if (configured) confirmed[change.itemId] = { optionId: change.optionId,
          optionName: change.optionName, groupId: configured.modifierGroupId,
          previousOptionId: projected[change.itemId]?.previousOptionId ?? null };
      }
      setSpicyOverrides(confirmed);
      onOptionSaved(edit.sessionId, selectedOption.optionName,
        result.changes?.at(-1)?.itemId ?? edit.sourceOrderItemId);
    } catch (error) {
      setSpicyOverrides(previous);
      setSpicyError({ key: requestKey, message: error instanceof Error ? error.message : "매운맛을 변경하지 못했습니다." });
    } finally { setSpicyBusy(false); }
  };
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const frame = window.requestAnimationFrame(tick);
    const timer = window.setInterval(tick, 60000);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(timer);
    };
  }, []);
  const update = (fn: (x: CancelState) => CancelState) =>
    setState((x) => fn(x.key === key ? x : empty(key)));
  const start = () =>
    update((x) => ({
      ...x,
      mode: true,
      draft: Object.fromEntries(
        editableItems.map((i) => [
          i.orderItemId,
          { checked: false, keep: i.effectiveQty, touched: false },
        ]),
      ),
    }));
  const close = () => setState(empty(key));
  const edit = (
    i: DetailItem,
    v: Partial<{ checked: boolean; keep: number; touched: boolean }>,
  ) =>
    update((x) => ({
      ...x,
      draft: { ...x.draft, [i.orderItemId]: { ...draft(i), ...v } },
      error: "",
    }));
  const toggle = (i: DetailItem) => {
    const current = draft(i);
    edit(
      i,
      current.checked
        ? { checked: false, keep: i.effectiveQty, touched: false }
        : { checked: true, keep: i.effectiveQty, touched: true },
    );
  };
  const adjustCancelQuantity = (item: DetailItem, maximum: number, action: "decrease" | "increase" | "remove") => {
    update(state => {
      const current = state.draft[item.orderItemId] ?? { checked: false, keep: item.effectiveQty, touched: false };
      const keep = nextPosCancelQuantity(current.keep, maximum, action);
      return { ...state, draft: { ...state.draft, [item.orderItemId]: { checked: true, keep, touched: true } }, error: "" };
    });
  };
  const execute = async (credentials?: { loginId: string; pin: string }) => {
    update((x) => ({ ...x, busy: true, error: "", pinError: false }));
    try {
      const r = await fetch("/api/order-items/cancellations/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cancellations: chosen.map((x) => ({
            orderItemId: x.i.orderItemId,
            qty: x.qty,
          })),
          componentQuantities: componentChanges.map(x => ({ orderItemId: x.i.orderItemId, quantity: x.quantity })),
          currentSessionId: sessionId,
          reason: c.reason,
          detail: c.detail,
          ...credentials,
        }),
      });
      const v = (await readJsonResponse(r, r.url, "API request")) as {
        success?: boolean;
        reauth?: boolean;
        message?: string;
      };
      if (v.reauth) {
        update((x) => ({ ...x, busy: false, confirm: false, reauth: true }));
        return;
      }
      if (!r.ok || !v.success) {
        const pinError = r.status === 409 && Boolean(credentials);
        update((x) => ({
          ...x,
          busy: false,
          pin: pinError ? "" : x.pin,
          pinError,
          error: v.message ?? "주문 취소에 실패했습니다.",
        }));
        return;
      }
      close();
      onCancellationSuccess();
    } catch {
      update((x) => ({
        ...x,
        busy: false,
        error: "취소 처리 중 네트워크 오류가 발생했습니다.",
      }));
    }
  };
  const orderedItems = (items: DetailItem[]) => {
    const childrenByParent = new Map<number, DetailItem[]>();
    const roots: DetailItem[] = [];
    for (const item of items) {
      if (item.itemType === "COMPONENT" && item.parentOrderItemId !== null) {
        childrenByParent.set(item.parentOrderItemId, [
          ...(childrenByParent.get(item.parentOrderItemId) ?? []),
          item,
        ]);
      } else {
        roots.push(item);
      }
    }
    roots.sort((a, b) => a.orderItemId - b.orderItemId);
    for (const children of childrenByParent.values()) {
      children.sort((a, b) => a.orderItemId - b.orderItemId);
    }
    const attached = new Set<number>();
    const ordered = roots.flatMap((item) => {
      const children = childrenByParent.get(item.orderItemId) ?? [];
      children.forEach((child) => attached.add(child.orderItemId));
      return [item, ...children];
    });
    return [
      ...ordered,
      ...items.filter(
        (item) =>
          item.itemType === "COMPONENT" &&
          item.parentOrderItemId !== null &&
          !attached.has(item.orderItemId),
      ),
    ];
  };
  const displaySummaryItems = Object.keys(spicyOverrides).length
    ? buildOrderSummaryRows(displayOrderDetails.filter(order => physicalSessionIds.includes(order.sessionId))
      .flatMap(order => order.items.map(item => ({ ...item, orderId: order.orderId }))))
    : items;
  const summaryItemIds = new Set(displaySummaryItems.flatMap(item => item.sourceOrderItemIds ?? []));
  const promotionVisibleItems = new Map(details.flatMap(order => order.items
    .filter(item => item.effectiveQty > 0 && item.status !== "CANCELLED" && summaryItemIds.has(item.orderItemId))
    .map(item => [item.orderItemId, order.orderId] as const)));
  const confirmedDiscounts = posConfirmedPromotionDisplay(currentPromotion?.rules ?? [], promotionVisibleItems);
  const renderDetailRows = (readOnly: boolean, scopedDetails = details, showTable = false) => scopedDetails.map((o, n) => (
    <section
      className={readOnly ? `pos-display-copy border-b py-2 last:border-0 ${detailOrangeTheme.border}` : "pos-display-copy py-1"}
      key={o.orderId}
    >
      <header className={readOnly ? `flex items-baseline gap-1.5 border-b pb-1 text-sm font-bold ${detailOrangeTheme.border} ${detailOrangeTheme.deepText}` : "flex items-baseline gap-1.5 rounded bg-[#EDE8DF] px-2 py-1 text-sm font-bold text-[#61564A]"}>
        {showTable && <span>{sessionTableNos[o.sessionId] ? salePlaceLabel(sessionTableNos[o.sessionId]) : `세션 ${o.sessionId}`} ·</span>}
        <span>{readOnly ? `${scopedDetails.slice(0, n).filter(previous => previous.sessionId === o.sessionId).length + 1}차 주문` : "주문"}</span>
        <time className={readOnly ? `font-medium ${detailOrangeTheme.text}` : "font-medium text-[#61564A]"}>({time(o.orderedAt)})</time>
      </header>
      {orderedItems(o.items).map((i) => {
        const cancellationLayout = !readOnly && c.mode;
        const d = draft(i),
          editableComponent = !readOnly && c.mode && isFreeComponent(i) && i.status !== "CANCELLED" &&
            o.items.some(parent => parent.orderItemId === i.parentOrderItemId && parent.status !== "CANCELLED") &&
            (o.status === "OPEN" || o.status === "ACCEPTED"),
          selectable = !readOnly && c.mode && (o.status === "OPEN" || o.status === "ACCEPTED") && i.status !== "CANCELLED" &&
            (i.parentOrderItemId === null || o.items.some(parent => parent.orderItemId === i.parentOrderItemId && parent.status !== "CANCELLED")) &&
            (editableComponent || i.effectiveQty > 0),
          selectedForCancellation = selectable && d.checked,
          hasCancellationPlanned = selectedForCancellation && !editableComponent && d.keep < i.effectiveQty,
          fullyCancelled = i.status === "CANCELLED" || o.status === "CANCELLED" || (i.effectiveQty === 0 && i.cancelledQty > 0),
          effectiveAmount = i.itemType === "SERVICE" ? 0 : Number(i.unitPrice) * i.effectiveQty,
          optionLabel = i.options.slice().sort((left, right) =>
            (left.modifierOptionId ?? 0) - (right.modifierOptionId ?? 0) || left.optionName.localeCompare(right.optionName, "ko"),
          ).map(option => `${option.optionName}${option.independentQty && option.qty > 1 ? ` ×${option.qty}` : ""}`).join(", ");
        if (cancellationLayout) {
          const maximum = editableComponent ? i.qty : i.effectiveQty;
          const displayedQty = d.checked ? d.keep : i.effectiveQty;
          const buttonClass = "grid size-10 place-items-center rounded-lg border border-[#D9DDE3] bg-[#F2F3F5] text-lg font-bold text-[#2B2F36] active:bg-slate-300 disabled:opacity-35";
          return <div className="mt-2 grid grid-cols-[minmax(0,1fr)_128px_40px_minmax(58px,auto)] items-center gap-1 text-sm" key={i.orderItemId}>
            <span className={`min-w-0 break-words font-medium ${displayedQty === 0 || fullyCancelled ? "text-slate-400 line-through" : ""}`}>{i.itemName}</span>
            <span className="grid grid-cols-[40px_1fr_40px] items-center text-center">
              <button aria-label={`${i.itemName} 수량 감소`} className={buttonClass} disabled={!selectable || displayedQty <= 0} onClick={() => adjustCancelQuantity(i, maximum, "decrease")} type="button">−</button>
              <b className="tabular-nums">{displayedQty}</b>
              <button aria-label={`${i.itemName} 수량 증가`} className={buttonClass} disabled={!selectable || displayedQty >= maximum} onClick={() => adjustCancelQuantity(i, maximum, "increase")} type="button">+</button>
            </span>
            <button aria-label={`${i.itemName} 전체 취소`} className="grid size-10 place-items-center rounded-lg text-slate-600 active:bg-slate-200 disabled:opacity-35" disabled={!selectable || displayedQty === 0} onClick={() => adjustCancelQuantity(i, maximum, "remove")} type="button">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 4h4M6 7l1 13h10l1-13M10 11v5M14 11v5" /></svg>
            </button>
            <b className="whitespace-nowrap text-right tabular-nums">{money(i.itemType === "SERVICE" || editableComponent ? 0 : Number(i.unitPrice) * displayedQty)}</b>
          </div>;
        }
        return (
          <div
            className={`pos-display-copy mt-2 rounded-lg ${i.itemType === "COMPONENT" && i.parentOrderItemId !== null ? "ml-3" : ""} ${selectable ? "cursor-pointer px-2 py-1 transition hover:bg-orange-50" : ""} ${selectedForCancellation ? "bg-orange-50 ring-1 ring-orange-200" : ""}`}
            key={i.orderItemId}
            onClick={() => selectable && (editableComponent
              ? edit(i, { checked: !d.checked, keep: i.effectiveQty, touched: true })
              : toggle(i))}
          >
            <div className={`grid items-center text-sm ${cancellationLayout
              ? "grid-cols-[minmax(0,1fr)_minmax(44px,60px)_minmax(120px,124px)_minmax(52px,68px)] gap-1.5"
              : "grid-cols-[minmax(0,1fr)_52px_52px_68px] gap-1"}`}>
              <MeasuredMenuLabel
                className={`block min-w-0 overflow-hidden whitespace-nowrap font-medium ${hasCancellationPlanned ? "text-orange-800 line-through" : selectedForCancellation ? "text-orange-800" : fullyCancelled ? "text-slate-500 line-through" : ""}`}
                name={i.itemName}
                optionLabel={optionLabel || undefined}
                prefix={i.itemType === "COMPONENT" && i.parentOrderItemId !== null ? "└" : undefined}
                tail={i.itemType === "SERVICE" ? "무료제공" : undefined}
              />
              <span
                className={`text-right ${fullyCancelled ? "text-slate-400" : "text-slate-500"}`}
              >
                {money(i.itemType === "SERVICE" ? 0 : Number(i.unitPrice))}
              </span>
              {selectedForCancellation ? (
                <span className="flex min-w-0 flex-col items-center text-center">
                  <span className="grid w-full grid-cols-[40px_minmax(2ch,1fr)_40px] items-center gap-2 text-center">
                  <button
                    disabled={d.keep <= 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      edit(i, {
                        keep: Math.max(0, d.keep - 1),
                        checked: true,
                        touched: true,
                      });
                    }}
                    type="button"
                    className="size-10 rounded-lg border border-orange-200 bg-white text-lg font-bold text-orange-700"
                  >
                    −
                  </button>
                  <b className="tabular-nums text-orange-700">{d.keep}</b>
                  <button
                    disabled={d.keep >= (editableComponent ? i.qty : i.effectiveQty)}
                    onClick={(e) => {
                      e.stopPropagation();
                      edit(i, {
                        keep: Math.min(editableComponent ? i.qty : i.effectiveQty, d.keep + 1),
                        checked: true,
                        touched: true,
                      });
                    }}
                    type="button"
                    className="size-10 rounded-lg border border-orange-200 bg-white text-lg font-bold text-orange-700"
                  >
                    +
                  </button>
                  </span>
                  {!editableComponent && d.keep < i.effectiveQty && <small className="mt-0.5 whitespace-nowrap text-[11px] font-semibold leading-tight text-red-600">{i.effectiveQty - d.keep}개 취소예정</small>}
                </span>
              ) : (
                <span
                  className={`text-center ${fullyCancelled ? "text-slate-400" : "text-slate-500"}`}
                >
                  ×{i.effectiveQty}
                </span>
              )}
              <b
                className={`text-right ${fullyCancelled ? "text-slate-400" : ""}`}
              >
                {money(effectiveAmount)}
              </b>
            </div>
            {!readOnly && !showTable && combinePosDiscountLines(confirmedDiscounts.byItem.get(i.orderItemId) ?? []).map(discount =>
              <div className={`grid ${cancellationLayout ? "grid-cols-[minmax(0,1fr)_minmax(44px,60px)_minmax(120px,124px)_minmax(52px,68px)] gap-1.5" : "grid-cols-[minmax(0,1fr)_52px_52px_68px] gap-1"} text-xs text-red-600`} data-pos-promotion-detail key={discount.promotionId}><span>{discount.name}</span><span /><span /><b className="text-right">- {money(discount.amount)}</b></div>)}
            {i.cancelledQty > 0 && !fullyCancelled && (
              <p className={`ml-2 mt-1 text-xs font-semibold ${detailOrangeTheme.text}`}>
                취소 완료 {i.cancelledQty}
              </p>
            )}
          </div>
        );
      })}
    </section>
  ));
  const rows = renderDetailRows(false);
  const partyRows = party
    ? buildPartyOrderRows(
        orderDetails
          .filter((order) => party.sessionIds.includes(order.sessionId))
          .flatMap((order) => order.items.map((item) => ({ ...item, orderId: order.orderId, sessionId: order.sessionId }))),
      )
    : [];
  const orderGrossTotal =
    total +
    discounts
      .filter((discount) => physicalSessionIds.includes(discount.sessionId))
      .reduce((sum, discount) => sum + Number(discount.discountAmount), 0);
  const partyTotal = partyRows.reduce(
    (sum, item) => sum + item.total + item.components.reduce((childSum, child) => childSum + child.total, 0),
    0,
  );
  const partyTableNos = party?.tableNos ?? [];
  const partyTotals = party?.totals ?? null;
  const partyFinancials = party?.financials ?? null;
  const partySessionIds = party?.sessionIds ?? [];
  const selectedDiscounts = discounts.filter((discount) =>
    physicalSessionIds.includes(discount.sessionId),
  );
  const partyDiscounts = discounts.filter((discount) =>
    partySessionIds.includes(discount.sessionId),
  );
  const partyGross = partyFinancials?.gross ?? partyTotal;
  const partyDiscountTotal = partyFinancials?.discount ?? partyDiscounts.reduce(
    (sum, discount) => sum + Number(discount.discountAmount),
    0,
  );
  const partyKnownDiscount = partyDiscounts.reduce((sum, discount) => sum + Math.max(0, Number(discount.discountAmount) || 0), 0)
    + partyPromotionRows.reduce((sum, row) => sum + row.amount, 0);
  const partyRowsMatch = partyKnownDiscount <= partyDiscountTotal;
  const partyPrepaidTotal = partyFinancials?.prepaid ?? 0;
  const partyReceivable = partyFinancials?.remaining ?? Math.max(0, partyGross - partyDiscountTotal - partyPrepaidTotal);
  // The upper billing area always represents the selected physical table.
  // Party aggregates are displayed separately in the party-order section.
  const billingDiscounts = selectedDiscounts;
  const billingGrossTotal = orderGrossTotal;
  const billingDiscountTotal = billingDiscounts.reduce(
    (sum, discount) => sum + Math.max(0, Number(discount.discountAmount) || 0),
    0,
  ) + Math.max(0, currentPromotion?.discount ?? 0);
  const hasBillingDiscount = billingDiscountTotal > 0;
  const hasSeparateDiscount = billingDiscounts.some(discount => Number(discount.discountAmount) > 0) || confirmedDiscounts.unassigned.length > 0;
  const prepaidAmount = selected?.prepaidAmount ?? 0;
  const receivableAmount = Math.max(
    0,
    (selected?.paymentTotal ?? total) - prepaidAmount,
  );
  const prepaidRow = prepaidAmount > 0 ? (
    <div className="mt-2 flex justify-between text-sm text-slate-900">
      <span>선불금액</span>
      <b className="text-blue-600">- {money(prepaidAmount)}</b>
    </div>
  ) : null;
  const partyOrdersSection = (viewTab: "summary" | "detail") =>
    partySessionIds.length > 0 ? (
      <section className={`mt-5 border-t-2 pt-3 ${viewTab === "detail" ? detailOrangeTheme.border : "border-violet-200"}`}>
        <h3 className={`mb-2 text-sm font-extrabold ${viewTab === "detail" ? detailOrangeTheme.deepText : "text-violet-800"}`}>
          일행 주문
        </h3>
        <div className="flex flex-col gap-y-[7px] py-2">
          {c.mode && viewTab === "detail" ? renderDetailRows(false, partySourceDetails, true) : partyRows.map((item) => (
            <div className="space-y-1" key={item.rowKey}>
              {[item, ...item.components].map((row, index) => (
                <div
                  className={`grid ${viewTab === "detail" && c.mode ? "grid-cols-[minmax(0,1fr)_minmax(44px,60px)_minmax(120px,124px)_minmax(52px,68px)] gap-1.5" : "grid-cols-[minmax(0,1fr)_52px_52px_68px] gap-1"} items-center text-sm ${index > 0 ? "pl-3 text-slate-600" : ""}`}
                  key={row.rowKey}
                >
                  <MeasuredMenuLabel
                    className="block min-w-0 overflow-hidden whitespace-nowrap font-medium"
                    name={row.name}
                    optionLabel={row.optionLabel}
                    prefix={index > 0 ? "└" : undefined}
                  />
                  <span className="text-right text-slate-500">
                    {new Intl.NumberFormat("ko-KR").format(row.itemType === "SERVICE" ? 0 : row.unitPrice)}
                  </span>
                  <span className="text-center text-slate-500">× {row.qty}</span>
                  <b className="text-right">{money(row.total)}</b>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className={`mt-3 space-y-1 border-t pt-3 text-sm ${viewTab === "detail" ? detailOrangeTheme.border : "border-violet-100"}`}>
          <div className="flex justify-between"><span>일행 주문금액</span><b>{money(partyGross)}</b></div>
          {partyDiscountTotal > 0 && (partyRowsMatch ? <>
            {partyDiscounts.filter(discount => Number(discount.discountAmount) > 0).map((discount, index) => <div className="flex justify-between text-red-600" key={`${discount.sessionId}:${index}`}><span>{discount.label}</span><b>- {money(Number(discount.discountAmount))}</b></div>)}
            {partyPromotionRows.map(row => <div className="flex justify-between text-red-600" data-pos-promotion-detail key={row.promotionId}><span>{row.name}</span><b>- {money(row.amount)}</b></div>)}
            {partyDiscountTotal > partyKnownDiscount && <div className="flex justify-between text-red-600"><span>할인금액</span><b>- {money(partyDiscountTotal - partyKnownDiscount)}</b></div>}
          </> : <div className="flex justify-between text-red-600"><span>할인금액</span><b>- {money(partyDiscountTotal)}</b></div>)}
          {partyPrepaidTotal > 0 && <div className="flex justify-between"><span>선불금액</span><b className="text-blue-600">- {money(partyPrepaidTotal)}</b></div>}
        </div>
        <div className={`mt-2 flex justify-between border-t pt-3 text-base font-extrabold ${viewTab === "detail" ? detailOrangeTheme.border : "border-violet-200"}`}>
          <span>일행 받을금액</span>
          <b className={`text-xl font-extrabold ${viewTab === "detail" ? detailOrangeTheme.text : "text-violet-700"}`}>
            {money(partyReceivable)}
          </b>
        </div>
      </section>
    ) : null;
  const renderOrderContent = (viewTab: "summary" | "detail", readOnly = false) => (
    <div className={readOnly ? (viewTab === "summary" ? "py-3" : "py-2") : viewTab === "summary" ? "pos-order-content" : "pos-order-items-scroll min-h-0 flex-1 overflow-y-auto py-2"}>
      <div className={!readOnly && viewTab === "summary" ? "pos-order-items-scroll py-3" : ""}>
        {viewTab === "summary"
          ? displaySummaryItems.length
            ? <OrderSummaryRows items={displaySummaryItems} discountsByItem={!readOnly ? confirmedDiscounts.byItem : undefined} onOptionClick={!readOnly ? openSpicyEdit : undefined}
                canEditOption={!readOnly ? row => (row.sourceOrderItemIds?.length ?? 1) === 1 && spicyEditSource(row) !== null : undefined} />
            : <p className="py-6 text-center text-sm text-slate-400">현재 주문 내역이 없습니다.</p>
          : details.length
            ? readOnly ? renderDetailRows(true) : rows
            : <p className="py-6 text-center text-sm text-slate-400">현재 주문 내역이 없습니다.</p>}
        {hasSeparateDiscount && <>
          <div className={`mt-3 border-t ${viewTab === "summary" ? "border-blue-200" : detailOrangeTheme.border} pt-3 text-sm text-slate-900`}>
            {billingDiscounts.filter(discount => Number(discount.discountAmount) > 0).map((discount, index) => <div className="flex justify-between text-red-600" key={`${discount.sessionId}:${index}`}><span>{discount.label}</span><b>- {money(Number(discount.discountAmount))}</b></div>)}
            {combinePosDiscountLines(confirmedDiscounts.unassigned).map(row => <div className="flex justify-between text-red-600" data-pos-promotion-detail key={row.promotionId}><span>{row.name}</span><b>- {money(row.amount)}</b></div>)}
          </div>
        </>}
        {hasBillingDiscount && prepaidRow}
        <div className={`mt-3 flex justify-between ${hasSeparateDiscount ? "" : `border-t ${viewTab === "summary" ? "border-blue-200" : detailOrangeTheme.border} pt-3`} text-base font-bold text-slate-900`}>
          <span>받을금액</span>
          <span className="flex items-baseline gap-2">{hasBillingDiscount && <del className="text-xs font-normal text-slate-400">{money(billingGrossTotal)}</del>}<b className="text-lg font-extrabold text-blue-700">{money(receivableAmount)}</b></span>
        </div>
        {partyOrdersSection(viewTab)}
      </div>
    </div>
  );
  return (
    <section className="relative flex min-h-0 flex-1 flex-col rounded-2xl bg-white p-4 shadow-sm">
      <nav className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
        {tabs.map(([k, l]) => (
          <button
            className={`relative overflow-hidden rounded-lg py-2 text-[10px] font-bold ${tab === k ? `${styles[k].bg} text-white` : "border border-slate-200 bg-white text-slate-500"}`}
            key={k}
            onClick={() => setTab(k)}
            type="button"
          >
            <i
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 size-4 rounded-br-[2rem] brightness-75"
              style={{ backgroundColor: styles[k].color }}
            />
            <span className="relative">{l}</span>
          </button>
        ))}
      </nav>
      <div className={`mt-1.5 h-[3px] rounded-full ${styles[tab].bg}`} />
      <div
        className="flex min-h-0 flex-1 flex-col rounded-xl px-2.5"
        style={{ backgroundColor: styles[tab].tint }}
      >
        {tab !== "kitchen" && <>
          <OrderTableInfoHeader selected={selected} selectedCustomer={selectedCustomer} partyTableNos={partyTableNos} partyTotals={partyTotals} now={now} onSelectCustomer={() => setCustomerSelectOpen(true)} />
        </>}
        <div className="min-h-0 flex flex-1 flex-col">
          {tab === "kitchen" ? (
            <PosKitchenAlertPanel />
          ) : tab === "summary" ? (
            renderOrderContent("summary")
          ) : tab === "pending" ? (
            <div className="pos-order-content">
              <div className="pos-order-items-scroll py-3">
                {cart.length ? (
                  <PendingCartRows cart={cart} submitting={submitting} adjustCartItem={adjustCartItem} adjustCartComponent={adjustCartComponent} discountsByLine={activeCartPromotion ? new Map(Object.entries(activeCartPromotion.byLine).map(([index, lines]) => [Number(index), lines])) : undefined} />
                ) : (
                  <p className="py-6 text-center text-sm text-slate-400">
                    현재 주문 예정 내역이 없습니다.
                  </p>
                )}
              </div>
              {activeCartPromotion?.unassigned.map(discount => <div className="grid grid-cols-[1fr_52px_76px_58px] gap-1 text-xs text-red-700" key={discount.promotionId}><span>{discount.name}</span><span /><span /><span className="text-right">− {money(discount.amount)}</span></div>)}
              {cartPromotionStatus === "loading" && <p className="text-xs text-slate-500" role="status">예상 할인 확인 중</p>}
              {cartPromotionStatus === "failed" && <p className="text-xs text-amber-700" role="status">예상 할인 미확인</p>}
              <div className="flex justify-between border-t border-violet-200 pt-3 font-bold">
                <span>주문 예정 금액</span>
                <span className="flex items-baseline gap-2">{activeCartPromotion && activeCartPromotion.discount > 0 && <del className="text-xs font-normal text-slate-400">{money(activeCartPromotion.subtotal)}</del>}<b className="text-blue-700">{money(activeCartPromotion?.expectedTotal ?? cartTotal)}</b></span>
              </div>
              {submitError && (
                <p className="text-sm text-red-600">{submitError}</p>
              )}
            </div>
          ) : renderOrderContent("detail")}
        </div>
        {tab === "detail" &&
          (c.mode ? (
            <div className="shrink-0 pb-2.5 pt-3">
              <p className={`mb-2 text-center text-sm font-medium ${detailOrangeTheme.deepText}`}>
                취소할 메뉴를 선택하고 취소 수량을 조절하세요.
              </p>
              {c.error && (
                <p className="mb-2 text-center text-sm text-red-600">
                  {c.error}
                </p>
              )}
              <div className="grid grid-cols-[35fr_65fr] gap-2">
                <button
                  className="min-h-14 rounded-xl bg-slate-100 font-bold"
                  disabled={c.busy}
                  onClick={close}
                  type="button"
                >
                  취소
                </button>
                <button
                  className={`min-h-14 rounded-xl font-bold ${cancelModeExecuteButtonClass}`}
                  disabled={(!chosen.length && !componentChanges.length) || c.busy}
                  onClick={() => {
                    onBlockingUiChange(true);
                    update((x) => ({ ...x, confirm: true, error: "" }));
                  }}
                  type="button"
                >
                  주문취소 실행
                </button>
              </div>
            </div>
          ) : (
            <div className="shrink-0 pb-2.5 pt-3">
              <button
                className={`min-h-14 w-full rounded-xl font-bold ${cancelModeEntryButtonClass}`}
                disabled={!sessionId || (!cancelables.length && !freeComponents.length)}
                onClick={start}
                type="button"
              >
                주문취소
              </button>
            </div>
          ))}
        {tab === "summary" && (
          <div className="shrink-0 pb-2.5 pt-3">
            {receiptDraftMode && (
              <fieldset className="mb-3 grid grid-cols-2 gap-2">
                <legend className="mb-1 text-sm font-bold text-slate-600">문서에 표시할 결제수단</legend>
                <button aria-pressed={receiptDraftPaymentMethod === "CASH"} className={`min-h-11 rounded-xl font-bold ${receiptDraftPaymentMethod === "CASH" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`} onClick={() => onReceiptDraftPaymentMethodChange?.("CASH")} type="button">현금</button>
                <button aria-pressed={receiptDraftPaymentMethod === "CARD"} className={`min-h-11 rounded-xl font-bold ${receiptDraftPaymentMethod === "CARD" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`} onClick={() => onReceiptDraftPaymentMethodChange?.("CARD")} type="button">카드</button>
              </fieldset>
            )}
            {partyCustomerKey && selected?.sessionId && selected.groupId !== null && <PartyCustomerControl
              key={partyCustomerKey} groupId={selected.groupId} sessionId={selected.sessionId}
              className="mb-2 min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-800"
              onOpenChange={open => setOpenPartyCustomerKey(open ? partyCustomerKey : null)} />}
            <button
              className="min-h-14 w-full rounded-xl bg-blue-600 font-bold text-white"
              disabled={receiptDraftMode ? !cart.length || submitting : !selected?.sessionId || (total <= 0 && selected.sessionKind !== "TAKEOUT_WALK_IN" && selected.sessionKind !== "TAKEOUT_PHONE")}
              onClick={() => {
                if (receiptDraftMode) {
                  onReceiptDraftPrint?.();
                  return;
                }
                onBlockingUiChange(true);
                setPaymentOpen(true);
              }}
              type="button"
            >
              {receiptDraftMode ? "결제" : "계산"}
            </button>
          </div>
        )}
        {tab === "pending" && (
          <div className="shrink-0 pb-2.5 pt-3">
            <div className="grid grid-cols-[35fr_65fr] gap-2">
              <button
                className="min-h-14 rounded-xl bg-slate-100 font-bold"
                disabled={!cart.length || submitting}
                onClick={requestClearCart}
                type="button"
              >
                비우기
              </button>
              <button
                className="min-h-14 rounded-xl font-bold text-white"
                style={{ backgroundColor: styles[tab].color }}
                disabled={!cart.length || submitting}
                onClick={submitCart}
                type="button"
              >
                {submitting ? "주문 중..." : "주문"}
              </button>
            </div>
          </div>
        )}
      </div>
      {c.confirm && (
        <Confirm
          c={c}
          chosen={chosen}
          componentChanges={componentChanges}
          amount={amount}
          close={() => update((x) => ({ ...x, confirm: false, error: "" }))}
          setReason={(reason) => update((x) => ({ ...x, reason, error: "" }))}
          setDetail={(detail) => update((x) => ({ ...x, detail, error: "" }))}
          submit={() => void execute()}
        />
      )}{" "}
      {c.reauth && (
        <Reauth
          c={c}
          close={() => update((x) => ({ ...x, reauth: false, error: "", pinError: false }))}
          set={(staffCode, pin) =>
            update((x) => ({ ...x, staffCode, pin, error: "", pinError: false }))
          }
          dismissPinError={() => update((x) => ({ ...x, error: "", pinError: false }))}
          submit={(staffCode, pin) => void execute({ loginId: staffCode, pin })}
        />
      )}
      {paymentOpen && selected && (
        <PaymentModal
          orderDetails={orderDetails}
          renderOrderDetails={sessionIds => {
            const scopedDetails = orderDetails.filter(order => sessionIds.includes(order.sessionId) && order.status !== "CANCELLED").slice().sort((a, b) => a.orderId - b.orderId);
            return scopedDetails.length
              ? renderDetailRows(true, scopedDetails, true)
              : <p className="py-6 text-center text-sm text-slate-400">현재 주문 내역이 없습니다.</p>;
          }}
          selectedCustomer={selectedCustomer}
          onSelectCustomer={selectCustomer}
          close={() => {
            setPaymentOpen(false);
            onCancellationSuccess();
          }}
          completed={() => {
            setPaymentOpen(false);
            onPaymentCompleted();
          }}
          onCashPaymentRegistered={onCashPaymentRegistered}
          onBusinessOpeningRequired={onBusinessOpeningRequired}
          onPrintReceipt={onPrintReceipt}
          receiptPrinting={receiptPrinting}
          tableId={selected.tableId}
          visitSessionId={selected.sessionId ?? undefined}
          sessionId={selected.sessionKind && selected.sessionKind !== "DINE_IN" ? selected.sessionId ?? undefined : undefined}
          tableNo={selected.sessionKind && selected.sessionKind !== "DINE_IN" ? "포장" : selected.tableNo}
        />
      )}
      {spicyError?.key === key && <p className="mt-2 rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-700" role="alert">{spicyError.message}</p>}
      {activeSpicyEdit && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/45 p-4" onClick={() => setSpicyEdit(null)}>
        <section aria-modal="true" className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-xl" onClick={event => event.stopPropagation()} role="dialog">
          <PosSubHeader backLabel="옵션 변경 닫기" onBack={() => setSpicyEdit(null)} title={activeSpicyEdit.title} />
          <div className="grid gap-2 p-5" style={{ gridTemplateColumns: `repeat(${activeSpicyEdit.choices.length}, minmax(0, 1fr))` }}>
            {activeSpicyEdit.choices.map(option => <button aria-pressed={option.modifierOptionId === activeSpicyEdit.selectedId}
              className={`flex min-h-[78px] items-center justify-center rounded-lg px-2 text-xs font-bold ${option.modifierOptionId === activeSpicyEdit.selectedId
                ? "border border-blue-600 bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}
              key={option.modifierOptionId} onClick={() => void selectSpicy(option)} type="button">{option.optionName}</button>)}
          </div>
        </section>
      </div>}
      {customerSelectOpen && (
        <CustomerSelectDialog
          selected={selectedCustomer}
          selectionEnabled={customerScopeKey !== null}
          onClose={() => setCustomerSelectOpen(false)}
          onSelect={customer => {
            if (customerScopeKey === null) return;
            selectCustomer(customer);
            if (customer) setCustomerSelectOpen(false);
          }}
        />
      )}
      {cartClearedToastId !== null && <div aria-live="polite" className="pointer-events-none fixed inset-0 z-[9999] flex items-center justify-center px-4" role="status">
        <div className="rounded-full bg-slate-800/95 px-4 py-2 text-sm font-semibold text-white shadow-lg">장바구니를 비웠습니다.</div>
      </div>}
    </section>
  );
}
function Confirm({
  c,
  chosen,
  componentChanges,
  amount,
  close,
  setReason,
  setDetail,
  submit,
}: {
  c: CancelState;
  chosen: Array<{ i: DetailItem; d: { keep: number }; qty: number }>;
  componentChanges: Array<{ i: DetailItem; quantity: number }>;
  amount: number;
  close: () => void;
  setReason: (s: string) => void;
  setDetail: (s: string) => void;
  submit: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
      <section className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-xl">
        <PosSubHeader backLabel="돌아가기" onBack={close} title="건별 주문 취소" />
        <div className="p-5">
        <section className="mt-5">
          <h3 className="text-sm font-bold">취소 내역</h3>
          <div className="mt-2 flex max-h-48 flex-col overflow-hidden rounded-xl border border-slate-200">
            <div className="grid shrink-0 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-500" style={cancelDetailGridStyle}>
              <span>메뉴명</span>
              <span className="text-right">단가</span>
              <span className="col-start-4 text-center">수량</span>
              <span className="col-start-5 text-right">금액</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {chosen.map((x) => (
                <div
                  className="grid border-b border-slate-100 px-3 py-2 text-sm last:border-0"
                  key={x.i.orderItemId}
                  style={cancelDetailGridStyle}
                >
                  <span className="truncate font-medium">{x.i.itemName}</span>
                  <span className="text-right">
                    {money(Number(x.i.unitPrice))}
                  </span>
                  <span className="col-start-4 text-center">{x.qty}</span>
                  <b className="col-start-5 text-right">
                    {money(x.qty * Number(x.i.unitPrice))}
                  </b>
                </div>
              ))}
              {componentChanges.map(({ i, quantity }) => (
                <div className="grid border-b border-slate-100 px-3 py-2 text-sm last:border-0" key={`component:${i.orderItemId}`} style={cancelDetailGridStyle}>
                  <span className="truncate font-medium">{i.itemName} 제공수량</span>
                  <span className="text-right">0</span>
                  <span className="col-start-4 text-center">{i.effectiveQty} → {quantity}</span>
                  <b className="col-start-5 text-right">0</b>
                </div>
              ))}
            </div>
            <div className="grid min-h-[48px] shrink-0 items-center border-t border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold" style={cancelDetailGridStyle}>
              <span className="col-span-4 text-xs font-bold text-slate-500">취소금액</span>
              <b className={`col-start-5 text-right font-extrabold ${detailOrangeTheme.text}`}>{money(amount)}</b>
            </div>
          </div>
        </section>
        <section className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <h3 className="text-sm font-bold">취소사유</h3>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {reasons.map((r, index) => (
              <button
                autoFocus={index === 0}
                className={`min-h-11 rounded-lg border text-sm font-bold ${c.reason === r ? detailOrangeTheme.selected : "border-slate-300 bg-white text-slate-700"}`}
                key={r}
                onClick={() => setReason(r)}
                type="button"
              >
                {r}
              </button>
            ))}
          </div>
          {c.reason === "기타" && (
            <input
              className="mt-2 min-h-11 w-full rounded-lg border px-3"
              onChange={(e) => setDetail(e.target.value)}
              placeholder="취소사유를 입력하세요."
              value={c.detail}
            />
          )}
        </section>
        {c.error && <p className="mt-2 text-sm text-red-600">{c.error}</p>}
        <button
          className={`mt-5 min-h-12 w-full rounded-xl font-bold ${cancelActionButtonClass}`}
          disabled={c.busy || (c.reason === "기타" && !c.detail.trim())}
          onClick={submit}
          type="button"
        >
          {c.busy ? "처리 중..." : "건별 주문 취소"}
        </button>
        </div>
      </section>
    </div>
  );
}
function Reauth({
  c,
  close,
  set,
  dismissPinError,
  submit,
}: {
  c: CancelState;
  close: () => void;
  set: (a: string, b: string) => void;
  dismissPinError: () => void;
  submit: (staffCode: string, pin: string) => void;
}) {
  const [employees, setEmployees] = useState<
    Array<{ loginId: string; role: string; hasPin: boolean; pinLength: 6 }>
  >([]);
  useEffect(() => {
    let mounted = true;
    void fetch("/api/staff/active")
      .then(
        (r) =>
          readJsonResponse(r, r.url, "API request") as Promise<{
            staff?: Array<{
              loginId: string;
              role: string;
              hasPin: boolean;
              pinLength: 6;
            }>;
          }>,
      )
      .then((data) => {
        if (mounted) setEmployees((data.staff ?? []).filter(employee => employee.hasPin));
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, []);
  const selectedPinLength = employees.find(employee => employee.loginId === c.staffCode)?.pinLength ?? 6;
  const enterDigit = (digit: string) => {
    if (!c.staffCode || c.busy || c.pin.length >= selectedPinLength) return;
    const pin = `${c.pin}${digit}`;
    set(c.staffCode, pin);
    if (pin.length === selectedPinLength) submit(c.staffCode, pin);
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/55 p-3">
      <section aria-label="취소자 재확인" aria-modal="true" className="relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-[390px] flex-col overflow-hidden rounded-2xl bg-white shadow-xl" role="dialog">
        <PosSubHeader backLabel="취소 인증 취소" onBack={close} title="취소자 재확인" />
        <p className="shrink-0 px-5 pt-3 text-center text-sm text-slate-600">직원 선택 후 PIN 확인</p>
        <PinAuthPanel
          label="직원 선택"
          people={employees}
          selectedLoginId={c.staffCode}
          selectionDisabled={c.busy}
          showLabels={false}
          largePeopleButtons
          spaciousPinGap
          scrollablePeople
          onSelect={(employee) => set(employee.loginId, "")}
          emptyMessage="선택할 수 있는 직원이 없습니다."
          pinInput={
            <PinInput
              ariaLabel="취소자 PIN"
              autoFocus={Boolean(c.staffCode)}
              className="!min-h-[60px]"
              disabled={!c.staffCode || c.busy}
              maxLength={selectedPinLength}
              keypadAligned
              onChange={(pin) => set(c.staffCode, pin)}
              onComplete={(pin) => c.staffCode && submit(c.staffCode, pin)}
              value={c.pin}
            />
          }
          keypad={
            <PinKeypad
              digitDisabled={!c.staffCode || c.busy || c.pin.length >= selectedPinLength}
              actionDisabled={!c.staffCode || c.busy || !c.pin.length}
              largeKeys
              onDigit={enterDigit}
              onBackspace={() => set(c.staffCode, c.pin.slice(0, -1))}
              onClear={() => set(c.staffCode, "")}
            />
          }
          footer={c.error && !c.pinError ? <p className="pt-2 text-center text-sm text-red-600">{c.error}</p> : undefined}
        />
        {c.pinError && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/45 p-5">
            <section aria-label="PIN 오류" aria-modal="true" className="w-full max-w-xs rounded-2xl bg-white p-5 text-center shadow-xl" role="alertdialog">
              <h2 className="text-lg font-extrabold text-slate-800">PIN 오류</h2>
              <p className="mt-2 text-sm text-slate-600">직원 또는 PIN이 올바르지 않습니다.</p>
              <button className="mt-5 min-h-11 w-full rounded-xl bg-blue-600 font-bold text-white" onClick={dismissPinError} type="button">확인</button>
            </section>
          </div>
        )}
      </section>
    </div>
  );
}
