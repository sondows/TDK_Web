import { aggregateSalesDisplayItems } from "./sales-item-aggregation";
import type { pendingCartReceiptRows } from "./pos-pending-cart";

// Printer-independent layout. The Device Agent only interprets these primitives.
export type PrintLogo = { width: number; height: number; pixelsBase64: string };
export type PrintCell = { value: string; width: number; align: "left" | "center" | "right" };
export type PrintCommand =
  | { type: "logo"; logo: PrintLogo }
  | { type: "text"; value: string; align: "left" | "center" | "right"; size: number; bold?: boolean }
  | { type: "row"; left?: string; right?: string; cells?: PrintCell[]; size: number; bold?: boolean }
  | { type: "line" }
  | { type: "feed"; lines: number }
  | { type: "barcode"; value: string; showHri?: boolean }
  | { type: "cut" };
export type PrintDocument = { commands: PrintCommand[] };
export const POS_STATEMENT_LABEL = "거래명세서 · 결제증빙 아님";

export type SalePrintInput = {
  storeInfo: { storeName: string; businessNumber: string; representative: string; phone: string; address: string };
  receiptLogo: PrintLogo | null;
  checkoutId: number;
  lookupCode?: string | null;
  isReprint: boolean;
  tableLabel: string;
  orderedAt: string;
  transactionAt: string;
  tableNos: string[];
  items: { menuId: number; itemName: string; itemType?: string; unitPrice: number; qty: number; amount: number }[];
  subtotalAmount?: number;
  discountAmount?: number;
  totalAmount: number;
  payments: {
    paymentId: number;
    method: string;
    methodCode?: string;
    amount: number;
    receivedAmount?: number;
    approvalNo?: string | null;
    paidAt?: string;
    cashReceived?: number | null;
    cashChange?: number | null;
    prepaidCreditAmount?: number;
    couponForfeitedAmount?: number;
  }[];
  customerConfirmation?: { paymentId: number; customerName: string; amount: number; balanceAfterPayment: number; barcodeValue: string };
};

export type AccountNoticeInput = {
  storeName: string;
  receiptLogo: PrintLogo | null;
  totalAmount: number;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
};

export type CustomerLedgerHeaderInput = {
  storeInfo: SalePrintInput["storeInfo"];
  receiptLogo: PrintLogo | null;
  customerName: string;
  periodLabel: string;
  printedAt: string;
};

const money = (amount: number) => amount.toLocaleString("ko-KR");
const row = (left: string, right: string, size = 24, bold = false): PrintCommand =>
  ({ type: "row", left, right, size, bold });
const text = (value: string, align: "left" | "center" | "right" = "center", size = 24, bold = false): PrintCommand =>
  ({ type: "text", value, align, size, bold });
const feed = (lines: number): PrintCommand => ({ type: "feed", lines });

function logoOrName(logo: PrintLogo | null, storeName: string): PrintCommand[] {
  return logo ? [{ type: "logo", logo }] : [text(storeName, "center", 40, true)];
}

export function buildPosStatementPrintDocument(input: {
  storeInfo: SalePrintInput["storeInfo"];
  receiptLogo: PrintLogo | null;
  createdAt: string;
  paymentMethod: "CASH" | "CARD";
  items: ReturnType<typeof pendingCartReceiptRows>;
  totalAmount: number;
}): PrintDocument {
  const printableText = (value: string) => value.replace(/\p{Cc}+/gu, " ").trim();
  const wrapped = (value: string, size = 24) => Array.from(printableText(value)).reduce<string[]>((chunks, char) => {
    const last = chunks.length - 1;
    if (last < 0 || chunks[last].length + char.length > 255) chunks.push(char);
    else chunks[last] += char;
    return chunks;
  }, []).map(chunk => text(chunk, "left", size));
  const columns = (unitPrice: string, qty: string, amount: string): PrintCommand => ({
    type: "row", size: 24, cells: [
      { value: unitPrice, width: 36, align: "right" },
      { value: qty, width: 23, align: "right" },
      { value: amount, width: 41, align: "right" },
    ],
  });
  const store = input.storeInfo;
  const commands: PrintCommand[] = [
    ...logoOrName(input.receiptLogo, printableText(store.storeName).slice(0, 255) || "TDK POS"),
    ...(input.receiptLogo ? wrapped(store.storeName) : []),
    text(POS_STATEMENT_LABEL, "center", 26, true),
    text(`결제수단 선택: ${input.paymentMethod === "CASH" ? "현금" : "카드"}`, "center", 24),
    ...wrapped(store.businessNumber && `사업자번호 ${store.businessNumber}`),
    ...wrapped(store.representative && `대표자 ${store.representative}`),
    ...wrapped(store.phone && `전화 ${store.phone}`),
    ...wrapped(store.address),
    row("작성 일시", input.createdAt),
    { type: "line" },
    columns("단가", "수량", "금액"),
    { type: "line" },
  ];
  for (const item of input.items) {
    commands.push(...wrapped(printableText(item.name) || "품목"), ...wrapped(item.detail, 20),
      columns(money(item.unitPrice), String(item.qty), money(item.amount)));
  }
  commands.push({ type: "line" }, row("합계금액", money(input.totalAmount), 26, true), feed(3), { type: "cut" });
  if (commands.length > 250) throw new Error("한 장에 출력할 수 있는 품목 수를 초과했습니다. 품목을 줄여 주세요.");
  return { commands };
}

function saleIdentityRows(input: SalePrintInput): PrintCommand[] {
  const store = input.storeInfo;
  return [
    row(`${store.address.trim()}${store.phone.trim() ? `(${store.phone.trim()})` : ""}`, store.businessNumber.trim()),
    row(input.transactionAt, input.tableNos.some(tableNo => /^(포장|방문포장|전화포장)\d{4}(?:-\d+)?$/.test(tableNo)) ? input.tableLabel : `TNo.${input.tableNos.join(".")}`, 24),
    { type: "line" },
  ];
}

/** Receipt-style store header for POS customer ledger output. */
export function buildCustomerLedgerHeader(input: CustomerLedgerHeaderInput): PrintCommand[] {
  const store = input.storeInfo;
  return [
    ...logoOrName(input.receiptLogo, store.storeName),
    feed(1),
    text(input.customerName, "center", 32, true),
    feed(1),
    row(`${store.address.trim()}${store.phone.trim() ? `(${store.phone.trim()})` : ""}`, store.businessNumber.trim()),
    row(input.printedAt, `기간: ${input.periodLabel}`, 24),
    { type: "line" },
  ];
}

export function buildCustomerLedgerFooter(currentBalance: number): PrintCommand[] {
  return [
    { type: "line" },
    row("현재 잔액", money(currentBalance), 24, true),
    feed(2),
    { type: "cut" },
  ];
}

function saleHeader(input: SalePrintInput, cardReprint: boolean): PrintCommand[] {
  const store = input.storeInfo;
  return [
    ...logoOrName(input.receiptLogo, store.storeName),
    feed(1),
    ...(cardReprint ? [text("카드 승인 영수증 재출력", "center", 28, true), feed(1)]
      : input.isReprint ? [text("[재출력]"), feed(1)] : []),
    ...saleIdentityRows(input),
  ];
}

function receiptFooter(commands: PrintCommand[], lookupCode?: string | null, showBarcodeHri = false) {
  commands.push(feed(1), { type: "line" }, text("이용해 주셔서 감사합니다.", "center", 24), feed(1));
  if (lookupCode) commands.push({ type: "barcode", value: lookupCode, showHri: showBarcodeHri }, feed(0.5));
  commands.push(feed(3), feed(2), { type: "cut" });
}

function salePaymentRows(payment: SalePrintInput["payments"][number], label = payment.method): PrintCommand[] {
  if (payment.couponForfeitedAmount && payment.couponForfeitedAmount > 0) {
    return [row(label, money(payment.amount)), row("쿠폰 미사용 소멸 · 잔돈 반환 불가", money(payment.couponForfeitedAmount))];
  }
  if (payment.methodCode !== "CASH") return [row(label, money(payment.amount))];
  // Historical cash payments without a tendered snapshot can only show the saved amount.
  const received = payment.cashReceived ?? payment.receivedAmount ?? payment.amount;
  const commands = [row(label, money(received))];
  if (payment.cashChange != null && payment.cashChange > 0) commands.push(row("거스름돈", money(payment.cashChange)));
  if (payment.prepaidCreditAmount != null && payment.prepaidCreditAmount > 0) {
    commands.push(row("선불금 적립", money(payment.prepaidCreditAmount)));
  }
  return commands;
}

export function buildSalePrintDocument(input: SalePrintInput, cardReprint = false): PrintDocument {
  const commands: PrintCommand[] = saleHeader(input, cardReprint);
  commands.push({ type: "row", cells: [
    { value: "상품명", width: 43, align: "left" },
    { value: "단가", width: 19, align: "right" },
    { value: "수량", width: 14, align: "right" },
    { value: "금액", width: 24, align: "right" },
  ], size: 24 }, { type: "line" });
  for (const item of aggregateSalesDisplayItems(input.items.map(item => ({ ...item, itemType: item.itemType ?? "NORMAL" })))) commands.push({ type: "row", cells: [
    { value: item.itemType === "COMPONENT" ? `  └ ${item.itemName}` : item.itemName, width: 43, align: "left" },
    { value: money(item.unitPrice), width: 19, align: "right" },
    { value: String(item.qty), width: 14, align: "right" },
    { value: money(item.amount), width: 24, align: "right" },
  ], size: 24 });
  commands.push({ type: "line" });
  if (cardReprint && input.subtotalAmount !== undefined && input.discountAmount) {
    commands.push(row("품목 합계", money(input.subtotalAmount)), row("할인금액", money(input.discountAmount)));
  }
  commands.push(row("총받을금액", money(input.totalAmount), 24, true));
  for (const payment of input.payments) {
    commands.push(...salePaymentRows(payment));
    if (cardReprint && payment.methodCode === "CARD" && payment.approvalNo?.trim()) {
      commands.push(row("카드 승인번호", payment.approvalNo.trim()));
      if (payment.paidAt) commands.push(row("승인일시", payment.paidAt.slice(0, 19).replace("T", " ")));
      commands.push(row("승인금액", money(payment.receivedAmount ?? payment.amount)));
    }
  }
  receiptFooter(commands, input.lookupCode);
  return { commands };
}

// Customer signature receipts are a separate print kind. Keep their existing
// detailed form while sharing the printer-independent row/item primitives.
export function buildCustomerConfirmationPrintDocument(input: SalePrintInput): PrintDocument {
  const customer = input.customerConfirmation;
  if (!customer) return buildSalePrintDocument(input);
  const commands: PrintCommand[] = [
    ...logoOrName(input.receiptLogo, input.storeInfo.storeName),
    text("영수증", "center", 32, true),
    feed(1),
    ...(input.isReprint ? [text("[재출력]"), feed(1)] : []),
    ...saleIdentityRows(input),
    { type: "row", cells: [
      { value: "상품명", width: 43, align: "left" }, { value: "단가", width: 19, align: "right" },
      { value: "수량", width: 14, align: "right" }, { value: "금액", width: 24, align: "right" },
    ], size: 24 }, { type: "line" }];
  for (const item of aggregateSalesDisplayItems(input.items.map(item => ({ ...item, itemType: item.itemType ?? "NORMAL" })))) commands.push({ type: "row", cells: [
    { value: item.itemName, width: 43, align: "left" }, { value: money(item.unitPrice), width: 19, align: "right" },
    { value: String(item.qty), width: 14, align: "right" }, { value: money(item.amount), width: 24, align: "right" },
  ], size: 24 });
  commands.push({ type: "line" }, row("총 결제금액", money(input.totalAmount), 24, true), feed(0.4));
  for (const payment of input.payments) {
    const selected = customer.paymentId === payment.paymentId;
    commands.push(...salePaymentRows(payment, selected ? "고객선불금" : payment.method));
    if (selected) commands.push(row(`(${customer.customerName} 결제 후 잔액`, `${money(customer.balanceAfterPayment)})`, 24));
  }
  commands.push(feed(0.4), { type: "line" }, text("고객확인", "left"), feed(3), { type: "line" });
  commands.push(feed(1), text("이용해 주셔서 감사합니다.", "center", 24), feed(1));
  if (input.lookupCode) commands.push({ type: "barcode", value: input.lookupCode, showHri: false }, feed(0.5));
  commands.push(feed(3), feed(2), { type: "cut" });
  return { commands };
}

export function buildAccountTransferPrintDocument(input: AccountNoticeInput): PrintDocument {
  return { commands: [
    ...logoOrName(input.receiptLogo, input.storeName),
    feed(1), text("계좌이체 입금안내", "center", 32, true), feed(1),
    { type: "line" }, row("총 결제금액", `${money(input.totalAmount)}원`, 34, true), { type: "line" },
    feed(1), row(`${input.bankName}(${input.accountHolder})`, input.accountNumber, 34, true), feed(1),
    { type: "line" }, feed(0.5), text("입금 후 직원에게 알려주세요."), feed(1), feed(3), { type: "cut" },
  ] };
}
