"use client";
import { readJsonResponse } from "@/lib/api-response";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import QrCodeLabelPrintModal from "./QrCodeLabelPrintModal";
import { QR_LABEL_BATCH_MAX } from "@/lib/qr-label-print-job";

type QrStatus = "UNUSED" | "IN_USE" | "LOCKED" | "RETIRED";
type TargetType = "UNASSIGNED" | "TABLE_ORDER" | "GUEST_MENU" | "WAITING";
type QrCode = {
  qrCodeId: number;
  managementNumber: string;
  targetType: TargetType;
  status: QrStatus;
  tableId: number | null;
  tableNo: string | null;
  preparationTableId?: number | null;
  preparationTableNo?: string | null;
  createdAt: string;
  updatedAt: string;
  history: Array<{ actionType: string; description: string | null; createdAt: string }>;
  attentionRequired?: boolean;
  attentionLabels?: string[];
};
type Table = { tableId: number; tableNo: string };
type Filter = "AVAILABLE" | "RETIRED" | "ALL";
type Dialog = "issue" | "print" | "label" | "png" | "connect" | null;
type IssueMode = "STANDARD" | "SELECTED_TABLES" | "ALL_TABLES";
type TargetChoice = "UNASSIGNED" | "GUEST_MENU" | "WAITING" | "ORPHANED_TABLE" | `TABLE:${number}`;

const accessAlertLabel: Record<string, string> = {
  OUTSIDE_BUSINESS_HOURS: "영업시간 외 접속",
  REPEATED_ACCESS: "5분 내 반복 접속",
  REPEATED_FAILURE: "5분 내 인증 실패 반복",
  RETIRED_QR_ACCESS: "폐기 QR 접속 시도",
};

function currentChoice(code: QrCode): TargetChoice {
  if (code.targetType === "TABLE_ORDER") return code.tableId ? `TABLE:${code.tableId}` : "ORPHANED_TABLE";
  return code.targetType;
}

function targetDescription(choice: TargetChoice, tables: Table[]): string {
  if (choice.startsWith("TABLE:")) {
    const tableId = Number(choice.slice("TABLE:".length));
    const table = tables.find(item => item.tableId === tableId);
    return table ? `테이블 ${table.tableNo}` : "테이블";
  }
  return choice === "UNASSIGNED" ? "미연결" : choice === "GUEST_MENU" ? "매장 메뉴 QR" : choice === "WAITING" ? "대기 QR" : "기존 테이블 연결 정보 없음";
}

function downloadBlob(blob: Blob, fileName: string) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

async function readDownload(response: Response, fallback: string) {
  if (response.ok) return response.blob();
  const result = await readJsonResponse(response, response.url, "API request").catch(() => null) as { message?: string } | null;
  throw new Error(result?.message ?? fallback);
}

function ActionIcon({ name }: { name: "more" | "search" | "refresh" | "close" }) {
  if (name === "search") return <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.5" stroke="currentColor" strokeWidth="1.8" /><path d="m16 16 4.2 4.2" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg>;
  if (name === "refresh") return <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24"><path d="M20 7v5h-5M4 17v-5h5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /><path d="M5.6 9A7 7 0 0 1 18 6.5L20 12M4 12l2 5.5A7 7 0 0 0 18.4 15" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>;
  if (name === "close") return <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg>;
  return <svg aria-hidden="true" className="size-5" fill="currentColor" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>;
}

function ModalFrame({ title, onClose, children, error }: { title: string; onClose: () => void; children: ReactNode; error?: string }) {
  return <div className="qr-no-print fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/45 p-0 sm:items-center sm:p-4"
    onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section aria-label={title} aria-modal="true" className="max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:max-w-xl sm:rounded-2xl" role="dialog">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        <button aria-label="닫기" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" onClick={onClose} type="button"><ActionIcon name="close" /></button>
      </div>
      {children}
      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
    </section>
  </div>;
}

export default function QrCodeManager() {
  const [codes, setCodes] = useState<QrCode[]>([]);
  const [tables, setTables] = useState<Table[]>([]);
  const [count, setCount] = useState(1);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("AVAILABLE");
  const [background, setBackground] = useState<"transparent" | "white">("transparent");
  const [selected, setSelected] = useState<number[]>([]);
  const [selectedTableIds, setSelectedTableIds] = useState<number[]>([]);
  const [choiceByQr, setChoiceByQr] = useState<Record<number, TargetChoice>>({});
  const [devTestEnabled, setDevTestEnabled] = useState(false);
  const [testSessionFor, setTestSessionFor] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [accessEventsTruncated, setAccessEventsTruncated] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [issueMode, setIssueMode] = useState<IssueMode>("STANDARD");
  const [headerMoreOpen, setHeaderMoreOpen] = useState(false);
  const [cardMenuFor, setCardMenuFor] = useState<number | null>(null);
  const [connectQrId, setConnectQrId] = useState<number | null>(null);
  const headerMoreRef = useRef<HTMLDivElement>(null);
  const cardMenuRef = useRef<HTMLDivElement>(null);
  const selectVisibleRef = useRef<HTMLInputElement>(null);

  const visibleCodes = useMemo(() => {
    const normalizedSearch = search.trim().toUpperCase();
    return codes.filter(code => {
      const matchesFilter = filter === "ALL"
        || (filter === "RETIRED" ? code.status === "RETIRED" : code.status === "UNUSED" || code.status === "IN_USE");
      return matchesFilter && (!normalizedSearch || code.managementNumber.includes(normalizedSearch));
    });
  }, [codes, filter, search]);
  const visibleSelectableCodes = useMemo(() => visibleCodes.filter(code => code.status !== "RETIRED"), [visibleCodes]);
  const selectedForExport = visibleSelectableCodes.filter(code => selected.includes(code.qrCodeId));
  const legacyLockedCount = codes.filter(code => code.status === "LOCKED").length;
  const allVisibleSelected = visibleSelectableCodes.length > 0
    && visibleSelectableCodes.every(code => selected.includes(code.qrCodeId));
  const someVisibleSelected = selectedForExport.length > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectVisibleRef.current) selectVisibleRef.current.indeterminate = someVisibleSelected;
  }, [someVisibleSelected]);

  useEffect(() => {
    if (!headerMoreOpen && cardMenuFor === null) return;
    const closeOutsideMenus = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (headerMoreOpen && !headerMoreRef.current?.contains(target)) setHeaderMoreOpen(false);
      if (cardMenuFor !== null && !cardMenuRef.current?.contains(target)) setCardMenuFor(null);
    };
    window.addEventListener("pointerdown", closeOutsideMenus);
    return () => window.removeEventListener("pointerdown", closeOutsideMenus);
  }, [headerMoreOpen, cardMenuFor]);

  useEffect(() => {
    if (!dialog) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setDialog(null); setCardMenuFor(null); }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [dialog]);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/admin/qr-codes", { cache: "no-store" });
    const result = await readJsonResponse(response, response.url, "API request") as { success?: boolean; codes?: QrCode[]; tables?: Table[]; accessEventsTruncated?: boolean; message?: string };
    if (!response.ok || !result.success) throw new Error(result.message ?? "QR 목록을 불러오지 못했습니다.");
    setCodes(result.codes ?? []);
    setSelected([]);
    setAccessEventsTruncated(result.accessEventsTruncated === true);
    const nextTables = result.tables ?? [];
    setTables(nextTables);
    const nextTableIds = new Set(nextTables.map(table => table.tableId));
    setSelectedTableIds(current => current.filter(id => nextTableIds.has(id)));
  }, []);

  const changeFilter = (next: Filter) => { setFilter(next); setSelected([]); };

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh().catch(reason => setError(reason instanceof Error ? reason.message : "QR 목록 오류")), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/qr-codes/test-session", { cache: "no-store", credentials: "same-origin" })
      .then(response => readJsonResponse(response, response.url, "API request") as Promise<{ enabled?: boolean }>)
      .then(result => { if (active) setDevTestEnabled(result.enabled === true); })
      .catch(() => { if (active) setDevTestEnabled(false); });
    return () => { active = false; };
  }, []);

  const issue = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/qr-codes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ count }) });
      const result = await readJsonResponse(response, response.url, "API request") as { success?: boolean; message?: string };
      if (!response.ok || !result.success) throw new Error(result.message ?? "발행에 실패했습니다.");
      await refresh();
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "발행에 실패했습니다.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const prepareTableQrs = async (allTables: boolean) => {
    const tableIds = [...selectedTableIds];
    if (!allTables && !tableIds.length) { setError("준비할 테이블을 선택해 주세요."); return false; }
    if (!window.confirm(allTables ? "아직 준비 QR이 없는 모든 활성 테이블에 교체용 QR을 준비할까요? 기존 QR은 계속 사용할 수 있습니다." : `선택한 ${tableIds.length}개 테이블에 교체용 QR을 준비할까요? 기존 QR은 계속 사용할 수 있습니다.`)) return false;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/qr-codes", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "PREPARE_TABLES", allTables, tableIds: allTables ? undefined : tableIds }) });
      const result = await readJsonResponse(response, response.url, "API request") as { success?: boolean; prepared?: number; message?: string };
      if (!response.ok || !result.success) throw new Error(result.message ?? "준비 QR 생성에 실패했습니다.");
      setSelectedTableIds([]); await refresh(); return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "준비 QR 생성에 실패했습니다."); return false; }
    finally { setBusy(false); }
  };

  const activatePreparation = async (code: QrCode) => {
    if (!window.confirm(`테이블 ${code.preparationTableNo}T에 준비한 QR(${code.managementNumber})을 활성화할까요? 기존 QR은 즉시 폐기되고, 이미 연결된 이용 고객은 유지됩니다. 미처리 주문이 있으면 활성화되지 않습니다.`)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/qr-codes", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qrCodeId: code.qrCodeId, action: "ACTIVATE_PREPARATION" }) });
      const result = await readJsonResponse(response, response.url, "API request") as { success?: boolean; message?: string };
      if (!response.ok || !result.success) throw new Error(result.message ?? "QR 활성화에 실패했습니다.");
      await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "QR 활성화에 실패했습니다."); }
    finally { setBusy(false); }
  };

  const updateTarget = async (code: QrCode) => {
    const choice = choiceByQr[code.qrCodeId] ?? currentChoice(code);
    if (choice === currentChoice(code)) return true;
    const nextTarget = targetDescription(choice, tables);
    const occupyingQr = choice.startsWith("TABLE:")
      ? codes.find(item => item.qrCodeId !== code.qrCodeId && item.tableId === Number(choice.slice(6)) && item.status !== "RETIRED")
      : undefined;
    let confirmation = `관리번호 ${code.managementNumber}의 연결 대상을 ${nextTarget}(으)로 변경할까요?`;
    if (code.status === "IN_USE" && choice === "UNASSIGNED") {
      confirmation += "\n\n사용 이력이 있는 QR은 재사용할 수 없으므로 폐기됩니다.";
    } else if (code.status === "IN_USE") {
      confirmation += "\n\n기존 연결이 해제됩니다.";
    }
    if (occupyingQr) {
      confirmation += `\n\n해당 테이블에 연결된 ${occupyingQr.managementNumber} QR은 연결 해제 후 영구 폐기됩니다. 새 QR 연결과 함께 하나의 작업으로 처리됩니다.`;
    }
    if (!window.confirm(confirmation)) {
      setChoiceByQr(current => ({ ...current, [code.qrCodeId]: currentChoice(code) }));
      return false;
    }

    setBusy(true);
    setError("");
    try {
      const body: Record<string, unknown> = { qrCodeId: code.qrCodeId, targetType: choice.startsWith("TABLE:") ? "TABLE_ORDER" : choice };
      if (choice.startsWith("TABLE:")) body.tableId = Number(choice.slice(6));
      const response = await fetch("/api/admin/qr-codes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await readJsonResponse(response, response.url, "API request") as { success?: boolean; message?: string };
      if (!response.ok || !result.success) throw new Error(result.message ?? "QR 연결 변경에 실패했습니다.");
      setChoiceByQr(current => { const next = { ...current }; delete next[code.qrCodeId]; return next; });
      await refresh();
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "QR 연결 변경에 실패했습니다.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const retire = async (code: QrCode) => {
    const linkedTableWarning = code.tableNo ? `

테이블 ${code.tableNo}의 QR 주문 접근이 즉시 중단됩니다.` : "";
    if (!window.confirm(`이 QR(${code.managementNumber})을 폐기하시겠습니까? 폐기된 QR은 다시 사용할 수 없습니다.${linkedTableWarning}`)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/qr-codes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ qrCodeId: code.qrCodeId, action: "RETIRE" }) });
      const result = await readJsonResponse(response, response.url, "API request") as { success?: boolean; message?: string };
      if (!response.ok || !result.success) throw new Error(result.message ?? "QR 폐기에 실패했습니다.");
      setSelected(current => current.filter(id => id !== code.qrCodeId));
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "QR 폐기에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const openUsageHistory = (code: QrCode) => {
    const historyWindow = window.open(`/admin/qr-codes/${code.qrCodeId}/history`, "_blank");
    if (!historyWindow) {
      setError("새 탭이 차단되었습니다. 브라우저에서 팝업을 허용한 후 다시 시도해 주세요.");
      return;
    }
    historyWindow.opener = null;
  };
  const openCustomerTest = async (code: QrCode) => {
    if (!devTestEnabled || code.targetType !== "TABLE_ORDER" || code.status !== "IN_USE" || !code.tableId) return;
    const testWindow = window.open("about:blank", "_blank");
    if (!testWindow) {
      setError("새 탭이 차단되었습니다. 브라우저에서 팝업을 허용한 후 다시 시도해 주세요.");
      return;
    }
    testWindow.opener = null;
    setTestSessionFor(code.qrCodeId);
    setError("");
    try {
      const response = await fetch("/api/admin/qr-codes/test-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ qrCodeId: code.qrCodeId }),
      });
      const result = await readJsonResponse(response, response.url, "API request") as { success?: boolean; tableNo?: string; redirectTo?: string; message?: string };
      if (!response.ok || !result.success) throw new Error(result.message ?? "고객 화면 테스트를 시작하지 못했습니다.");
      const redirectTo = result.redirectTo === "/qrorder" || result.redirectTo === "/qrorder/join-required" ? result.redirectTo : "/qrorder/order";
      testWindow.location.replace(redirectTo);
    } catch (reason) {
      testWindow.close();
      setError(reason instanceof Error ? reason.message : "고객 화면 테스트를 시작하지 못했습니다.");
    } finally {
      setTestSessionFor(null);
    }
  };

  const savePng = async (code: QrCode) => {
    setExporting(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/qr-codes/${code.qrCodeId}/png?background=${background}`, { cache: "no-store" });
      downloadBlob(await readDownload(response, "PNG 저장에 실패했습니다."), `${code.managementNumber}.png`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "PNG 저장에 실패했습니다.");
    } finally {
      setExporting(false);
    }
  };

  const saveSelectedPngs = async () => {
    if (!selectedForExport.length) return false;
    setExporting(true);
    setError("");
    try {
      const response = await fetch("/api/admin/qr-codes/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ qrCodeIds: selectedForExport.map(code => code.qrCodeId), background }) });
      downloadBlob(await readDownload(response, "PNG ZIP 저장에 실패했습니다."), `TDKON_QR_${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }).replaceAll("-", "")}.zip`);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "PNG ZIP 저장에 실패했습니다.");
      return false;
    } finally {
      setExporting(false);
    }
  };

  const toggleSelected = (qrCodeId: number) => setSelected(current => current.includes(qrCodeId)
    ? current.filter(id => id !== qrCodeId)
    : [...current, qrCodeId]);
  const toggleVisible = () => {
    const selectableIds = visibleCodes.filter(code => code.status !== "RETIRED").map(code => code.qrCodeId);
    if (selectableIds.length && selectableIds.every(id => selected.includes(id))) {
      setSelected(current => current.filter(id => !selectableIds.includes(id)));
    } else {
      setSelected(current => [...new Set([...current, ...selectableIds])].slice(0, 500));
    }
  };

  return <div className="w-full text-slate-900">
    <style>{dialog === "label" ? "" : `@media print{@page{size:A4 portrait;margin:10mm}html,body{width:190mm!important;height:auto!important;margin:0!important;background:#fff!important}[data-admin-workspace-shell]{display:block!important;min-height:0!important;background:#fff!important}[data-admin-shell-header],[data-admin-workspace]>aside{display:none!important}[data-admin-workspace]{display:block!important;width:190mm!important;min-height:0!important}[data-admin-main]{display:block!important;box-sizing:border-box!important;width:190mm!important;min-width:0!important;max-width:none!important;margin:0!important;padding:0!important}body *{visibility:hidden!important;box-shadow:none!important}.qr-print-area,.qr-print-area *{visibility:visible!important}.qr-print-area{display:block!important;position:static!important;width:190mm!important;margin:0!important;padding:0!important;background:#fff!important}.qr-print-grid{display:grid!important;grid-template-columns:repeat(4,45mm)!important;grid-auto-rows:50mm!important;gap:3mm!important;width:189mm!important;margin:0!important}.qr-print-card{display:flex!important;box-sizing:border-box!important;width:45mm!important;height:50mm!important;min-width:45mm!important;max-width:45mm!important;min-height:50mm!important;max-height:50mm!important;overflow:hidden!important;break-inside:avoid!important;page-break-inside:avoid!important;border:0.3mm dashed #aaa!important;border-radius:0!important;padding:2mm!important;background:#fff!important;box-shadow:none!important}.qr-print-content{display:flex!important;width:100%!important;height:100%!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:2mm!important}.qr-print-details{display:contents!important}.qr-print-details>div{display:contents!important}.qr-print-image{display:block!important;width:35mm!important;height:35mm!important;max-width:35mm!important;max-height:35mm!important;flex:none!important;object-fit:contain!important}.qr-print-table{display:block!important;font-size:12pt!important;font-weight:800!important;line-height:1!important;text-align:center!important}.qr-print-identifier{display:block!important;box-sizing:border-box!important;width:35mm!important;max-width:35mm!important;flex:none!important;overflow:hidden!important;text-align:center!important;white-space:nowrap!important;word-break:normal!important;overflow-wrap:normal!important;font-family:ui-monospace,Consolas,monospace!important;font-size:6pt!important;line-height:1!important;letter-spacing:0!important}.qr-no-print,.qr-print-status,.qr-retired-card{display:none!important}.qr-print-area *{color:#000!important;background-color:transparent!important;box-shadow:none!important}}`}</style>
    <header className="qr-no-print flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-black sm:text-2xl">QR 발행·관리</h1>
      <div className="flex flex-wrap items-center gap-2">
        <button className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50" disabled={busy} onClick={() => { setIssueMode("STANDARD"); setDialog("issue"); setError(""); }} type="button">QR 발행</button>
        <button className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-50" onClick={() => { setError(""); setDialog("print"); }} type="button">인쇄</button>
        <button className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50" disabled={exporting || !selectedForExport.length} onClick={() => { setError(""); setDialog("png"); }} type="button">PNG 파일 저장</button>
        <div className="relative" ref={headerMoreRef}>
          <button aria-expanded={headerMoreOpen} aria-label="더보기" className="rounded-lg border border-slate-300 bg-white p-2.5 hover:bg-slate-50" onClick={() => { setHeaderMoreOpen(value => !value); setSearchOpen(false); setSearch(""); setSelected([]); }} type="button"><ActionIcon name="more" /></button>
          {headerMoreOpen && <div className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
            <button className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { setIssueMode("SELECTED_TABLES"); setDialog("issue"); setHeaderMoreOpen(false); setError(""); }} type="button">선택 테이블 교체 QR 준비</button>
            <button className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { setIssueMode("ALL_TABLES"); setDialog("issue"); setHeaderMoreOpen(false); setError(""); }} type="button">전체 테이블 교체 QR 준비</button>
            <div className="my-1 border-t" />
            <button className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { changeFilter("RETIRED"); setHeaderMoreOpen(false); }} type="button">폐기된 QR 조회</button>
            <button className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { changeFilter("ALL"); setHeaderMoreOpen(false); }} type="button">전체 상태 QR 조회</button>
            {legacyLockedCount > 0 && <p className="px-3 py-2 text-xs leading-5 text-amber-800">기존 잠금 상태 QR {legacyLockedCount}개는 변경 없이 보존되어 있습니다.</p>}
          </div>}
        </div>
        <button aria-label={searchOpen ? "검색 닫기" : "관리번호 검색"} aria-pressed={searchOpen} className={`rounded-lg border p-2.5 ${searchOpen ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-300 bg-white hover:bg-slate-50"}`} onClick={() => { setSearchOpen(open => { if (open) { setSearch(""); setSelected([]); } return !open; }); setHeaderMoreOpen(false); }} type="button"><ActionIcon name="search" /></button>
        <button aria-label="새로고침" className="rounded-lg border border-slate-300 bg-white p-2.5 hover:bg-slate-50" onClick={() => void refresh().catch(reason => setError(reason instanceof Error ? reason.message : "QR 목록 오류"))} type="button"><ActionIcon name="refresh" /></button>
      </div>
    </header>

    {searchOpen && <div className="qr-no-print mt-3 flex max-w-lg items-center gap-2 rounded-xl border border-slate-200 bg-white p-2">
      <label className="sr-only" htmlFor="qr-management-search">관리번호 검색</label>
      <input autoFocus className="min-w-0 flex-1 rounded-lg px-2 py-2 font-mono text-sm outline-none" id="qr-management-search" onChange={event => { setSearch(event.target.value); setSelected([]); }} placeholder="관리번호 검색" type="search" value={search} />
      {search && <button className="rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100" onClick={() => { setSearch(""); setSelected([]); }} type="button">초기화</button>}
    </div>}

    <div className="qr-no-print mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-slate-50 px-3 py-2.5">
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input checked={allVisibleSelected} disabled={!visibleSelectableCodes.length} onChange={toggleVisible} ref={selectVisibleRef} type="checkbox" />
        현재 목록 전체 선택
      </label>
      <span className="text-sm text-slate-600">선택 {selectedForExport.length}개</span>
      {selectedForExport.length > 0 && <button className="text-sm font-medium text-slate-600 underline" onClick={() => setSelected([])} type="button">선택 해제</button>}
      <label className="ml-auto flex items-center gap-2 text-sm">
        <span>조회 조건</span>
        <select aria-label="QR 조회 조건" className="rounded-lg border border-slate-300 bg-white px-3 py-2" onChange={event => changeFilter(event.target.value as Filter)} value={filter}>
          <option value="AVAILABLE">사용 가능</option><option value="RETIRED">폐기</option><option value="ALL">전체</option>
        </select>
      </label>
    </div>

    {error && <p className="qr-no-print mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
    {accessEventsTruncated && <p className="qr-no-print mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">최근 QR 접속기록 조회가 10,000건 한도에 도달했습니다. 기록량이 한도를 넘으면 오래된 QR의 이상징후가 목록에 나타나지 않을 수 있습니다.</p>}

    <div className="qr-print-area">
      <div className="qr-print-grid mt-4 grid w-full grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visibleCodes.map(code => {
          const locked = code.status === "LOCKED";
          const retired = code.status === "RETIRED";
          const statusText = retired ? "폐기" : locked ? "잠금" : code.status === "IN_USE" ? "사용 중" : "사용 가능";
          return <article className={`qr-print-card ${retired ? "qr-retired-card" : ""} min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4`} key={code.qrCodeId}>
            <div className="qr-print-content flex min-w-0 items-start gap-3">
              {!retired && <input aria-label={`${code.managementNumber} QR 선택`} checked={selected.includes(code.qrCodeId)} disabled={!selected.includes(code.qrCodeId) && selectedForExport.length >= 500} onChange={() => toggleSelected(code.qrCodeId)} type="checkbox" />}
              {!retired && <button aria-label={`${code.managementNumber} 사용 기록 열기`} className="shrink-0 border-0 bg-transparent p-0" onClick={() => openUsageHistory(code)} type="button"><Image alt={`QR ${code.managementNumber}`} className="qr-print-image size-20 sm:size-24" height={144} src={`/api/admin/qr-codes/${code.qrCodeId}/image`} unoptimized width={144} /></button>}
              <div className="qr-print-details min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <strong className="qr-print-identifier break-all font-mono text-base font-black tracking-tight">{code.managementNumber}</strong>
                  <span className={`qr-print-status shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${retired ? "bg-red-50 text-red-700" : locked ? "bg-amber-100 text-amber-900" : code.status === "IN_USE" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{statusText}</span>
                </div>
                {!retired && <p className="qr-print-target mt-1.5 text-sm text-slate-600">연결: {code.tableNo ? `${code.tableNo}T` : targetDescription(currentChoice(code), tables)}</p>}
                {code.preparationTableId && <p className="qr-no-print mt-1 text-xs font-medium text-emerald-700">교체 준비: {code.preparationTableNo}T</p>}
                {(code.preparationTableId || code.tableNo) && <strong className="qr-print-table mt-1 hidden">{code.preparationTableNo ?? code.tableNo}T</strong>}
                {retired && <p className="qr-no-print mt-1 text-xs text-slate-500">폐기 {new Date(code.updatedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</p>}
                {code.attentionRequired && <p className="qr-no-print mt-1 text-xs font-bold text-red-700">접속 이력: {(code.attentionLabels ?? []).map(label => accessAlertLabel[label] ?? "QR 접속 기록 확인 필요").join(", ") || "QR 접속 기록 확인 필요"}</p>}
              </div>
              <div className="qr-no-print relative shrink-0" ref={cardMenuFor === code.qrCodeId ? cardMenuRef : undefined}>
                <button aria-expanded={cardMenuFor === code.qrCodeId} aria-label={`${code.managementNumber} 더보기`} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50" onClick={() => setCardMenuFor(current => current === code.qrCodeId ? null : code.qrCodeId)} type="button"><ActionIcon name="more" /></button>
                {cardMenuFor === code.qrCodeId && <div className="absolute right-0 top-full z-30 mt-2 w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                  <button className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { setCardMenuFor(null); openUsageHistory(code); }} type="button">사용 기록 보기</button>
                  {!retired && <>
                  <button className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:text-slate-400" disabled={busy || locked} onClick={() => { setChoiceByQr(current => ({ ...current, [code.qrCodeId]: currentChoice(code) })); setConnectQrId(code.qrCodeId); setError(""); setDialog("connect"); setCardMenuFor(null); }} type="button">테이블 연결 변경</button>
                    <button className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:text-slate-400" disabled={exporting} onClick={() => { setCardMenuFor(null); void savePng(code); }} type="button">PNG 저장</button>
                    {code.preparationTableId && <button className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50" disabled={busy} onClick={() => { setCardMenuFor(null); void activatePreparation(code); }} type="button">교체 QR 활성화</button>}
                    {devTestEnabled && <button className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:text-slate-400" disabled={testSessionFor !== null || code.status !== "IN_USE" || code.targetType !== "TABLE_ORDER" || !code.tableId} onClick={() => { setCardMenuFor(null); void openCustomerTest(code); }} type="button">테스트창 열기</button>}
                    <div className="my-1 border-t" />
                    <button className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50" disabled={busy} onClick={() => { setCardMenuFor(null); void retire(code); }} type="button">폐기</button>
                  </>}
                </div>}
              </div>
            </div>
          </article>;
        })}
      </div>
    </div>
    {!visibleCodes.length && <p className="qr-no-print mt-8 text-center text-slate-500">{codes.length ? "검색 조건에 맞는 QR이 없습니다." : "발행된 QR이 없습니다."}</p>}

    {dialog === "issue" && <ModalFrame error={error} title="QR 발행" onClose={() => setDialog(null)}>
      <fieldset className="space-y-2" disabled={busy}>
        <legend className="sr-only">발행 방식</legend>
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-3"><input checked={issueMode === "STANDARD"} name="qr-issue-mode" onChange={() => setIssueMode("STANDARD")} type="radio" /><span><strong className="block text-sm">일반 QR 발행</strong><span className="text-xs text-slate-500">기본 선택 · 새 QR을 발행합니다.</span></span></label>
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-3"><input checked={issueMode === "SELECTED_TABLES"} name="qr-issue-mode" onChange={() => setIssueMode("SELECTED_TABLES")} type="radio" /><span><strong className="block text-sm">선택 테이블 교체용 QR 준비</strong><span className="text-xs text-slate-500">준비 후 활성화할 때까지 기존 QR은 계속 사용됩니다.</span></span></label>
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-3"><input checked={issueMode === "ALL_TABLES"} name="qr-issue-mode" onChange={() => setIssueMode("ALL_TABLES")} type="radio" /><span><strong className="block text-sm">전체 테이블 교체용 QR 준비</strong><span className="text-xs text-slate-500">아직 준비 QR이 없는 등록 활성 테이블을 대상으로 준비합니다.</span></span></label>
      </fieldset>
      {issueMode === "STANDARD" && <label className="mt-4 block text-sm font-medium">발행 수량
        <input className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" max={500} min={1} onChange={event => setCount(Number(event.target.value))} type="number" value={count} />
        <span className="mt-1 block text-xs text-slate-500">1~500개</span>
      </label>}
      {issueMode === "SELECTED_TABLES" && <div className="mt-4">
        <div className="mb-2 flex items-center justify-between gap-2"><strong className="text-sm">등록 테이블 {tables.length}개</strong>
          <button className="text-xs font-semibold text-blue-700 underline" onClick={() => setSelectedTableIds(selectedTableIds.length === tables.length ? [] : tables.map(table => table.tableId))} type="button">{selectedTableIds.length === tables.length ? "전체 선택 해제" : "전체 선택"}</button>
        </div>
        <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto rounded-lg border p-3 sm:grid-cols-4">
          {tables.map(table => <label className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-slate-50" key={table.tableId}><input checked={selectedTableIds.includes(table.tableId)} onChange={() => setSelectedTableIds(current => current.includes(table.tableId) ? current.filter(id => id !== table.tableId) : [...current, table.tableId])} type="checkbox" />{table.tableNo}T</label>)}
          {!tables.length && <p className="col-span-full py-3 text-sm text-slate-500">등록된 테이블이 없습니다.</p>}
        </div>
        <p className="mt-2 text-sm text-slate-600">선택 {selectedTableIds.length}개</p>
      </div>}
      {issueMode === "ALL_TABLES" && <div className="mt-4 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-900">대상 등록 테이블: {tables.length}개. QR 준비만 수행하며 기존 사용 QR은 그대로 유지됩니다. 새 QR은 별도 활성화 절차 전까지 연결을 변경하지 않습니다.</div>}
      <div className="mt-5 flex justify-end gap-2"><button className="rounded-lg border px-4 py-2 text-sm" disabled={busy} onClick={() => setDialog(null)} type="button">취소</button>
        <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={busy || (issueMode === "SELECTED_TABLES" && selectedTableIds.length === 0) || (issueMode === "STANDARD" && (!Number.isInteger(count) || count < 1 || count > 500))} onClick={async () => {
          const success = issueMode === "STANDARD" ? await issue() : await prepareTableQrs(issueMode === "ALL_TABLES");
          if (success) setDialog(null);
        }} type="button">{busy ? "처리 중…" : issueMode === "STANDARD" ? "발행" : "교체 QR 준비"}</button></div>
    </ModalFrame>}

    {dialog === "print" && <ModalFrame error={error} title="인쇄" onClose={() => setDialog(null)}>
      <p className="text-sm text-slate-600">선택 QR {selectedForExport.length}개 · 현재 조회 목록 인쇄 대상 {visibleSelectableCodes.length}개</p>
      <div className="mt-4 space-y-3">
        <button className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-4 text-left hover:bg-slate-50" onClick={() => { setDialog(null); window.print(); }} type="button"><span><strong className="block">A4 용지 인쇄</strong><span className="mt-1 block text-xs text-slate-500">기존 방식대로 현재 조회 목록을 인쇄합니다.</span></span><span aria-hidden="true">›</span></button>
        <button className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-4 text-left enabled:hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400" disabled={selectedForExport.length === 0 || selectedForExport.length > QR_LABEL_BATCH_MAX} onClick={() => { setError(""); setDialog("label"); }} type="button"><span><strong className="block">라벨 프린터 인쇄</strong><span className="mt-1 block text-xs">{selectedForExport.length === 0 ? "인쇄할 QR을 선택하세요." : selectedForExport.length > QR_LABEL_BATCH_MAX ? `안전한 일괄 인쇄는 한 번에 최대 ${QR_LABEL_BATCH_MAX}장까지 지원합니다.` : selectedForExport.length === 1 ? "선택한 QR 1개를 40 × 40 mm 라벨로 인쇄합니다." : `선택한 QR ${selectedForExport.length}개를 한 작업으로 연속 인쇄합니다.`}</span></span><span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">{selectedForExport.length > 0 && selectedForExport.length <= QR_LABEL_BATCH_MAX ? "사용 가능" : selectedForExport.length > QR_LABEL_BATCH_MAX ? "선택 줄이기" : "선택 필요"}</span></button>
      </div>
      <div className="mt-5 flex justify-end"><button className="rounded-lg border px-4 py-2 text-sm" onClick={() => setDialog(null)} type="button">닫기</button></div>
    </ModalFrame>}

    {dialog === "label" && selectedForExport.length > 0 && selectedForExport.length <= QR_LABEL_BATCH_MAX && <QrCodeLabelPrintModal selectedCodes={selectedForExport} onClose={() => setDialog(null)} />}

    {dialog === "png" && <ModalFrame error={error} title="PNG 파일 저장" onClose={() => setDialog(null)}>
      <p className="text-sm text-slate-600">선택된 QR {selectedForExport.length}개를 ZIP 파일로 저장합니다.</p>
      <fieldset className="mt-4 space-y-2" disabled={exporting}><legend className="mb-2 text-sm font-semibold">PNG 배경</legend>
        <label className="flex items-center gap-2 rounded-lg border p-3 text-sm"><input checked={background === "transparent"} name="qr-png-background" onChange={() => setBackground("transparent")} type="radio" />투명 배경</label>
        <label className="flex items-center gap-2 rounded-lg border p-3 text-sm"><input checked={background === "white"} name="qr-png-background" onChange={() => setBackground("white")} type="radio" />흰색 배경</label>
      </fieldset>
      <p className="mt-3 text-xs text-slate-500">투명 PNG는 밝은 바탕에서 사용하세요. ZIP은 한 번에 최대 500개까지 저장할 수 있습니다.</p>
      <div className="mt-5 flex justify-end gap-2"><button className="rounded-lg border px-4 py-2 text-sm" disabled={exporting} onClick={() => setDialog(null)} type="button">취소</button>
        <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={exporting || !selectedForExport.length} onClick={async () => { if (await saveSelectedPngs()) setDialog(null); }} type="button">{exporting ? "저장 중…" : "저장"}</button></div>
    </ModalFrame>}

    {dialog === "connect" && connectQrId !== null && (() => {
      const code = codes.find(item => item.qrCodeId === connectQrId);
      if (!code) return null;
      const locked = code.status === "LOCKED";
      const choice = choiceByQr[code.qrCodeId] ?? currentChoice(code);
      return <ModalFrame error={error} title="테이블 연결 변경" onClose={() => setDialog(null)}>
        <p className="mb-3 text-sm text-slate-600">관리번호 {code.managementNumber}</p>
        <label className="block text-sm font-medium">연결 대상
          <select className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2" disabled={busy} onChange={event => setChoiceByQr(current => ({ ...current, [code.qrCodeId]: event.target.value as TargetChoice }))} value={choice}>
            <option value="UNASSIGNED">미연결</option>
            {choice === "ORPHANED_TABLE" && <option disabled value="ORPHANED_TABLE">기존 테이블 연결 정보 없음</option>}
            {tables.map(table => <option key={table.tableId} value={`TABLE:${table.tableId}`}>테이블 {table.tableNo}</option>)}
            <option value="GUEST_MENU">매장 메뉴 QR</option><option value="WAITING">대기 QR</option>
          </select>
        </label>
        <div className="mt-5 flex justify-end gap-2"><button className="rounded-lg border px-4 py-2 text-sm" disabled={busy} onClick={() => setDialog(null)} type="button">취소</button>
          <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={busy || locked || choice === currentChoice(code)} onClick={async () => { if (await updateTarget(code)) setDialog(null); }} type="button">{busy ? "저장 중…" : "연결 저장"}</button></div>
      </ModalFrame>;
    })()}
  </div>;
}
