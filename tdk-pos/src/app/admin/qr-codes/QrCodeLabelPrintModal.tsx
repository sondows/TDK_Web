"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { readJsonResponse } from "@/lib/api-response";
import { isQrLabelPrintSettings, parseQrLabelSizeInput, parseQrLabelSizeMm, rememberQrLabelSize, restoreQrLabelSize, QR_LABEL_DEFAULT_SIZE_MM,
  QR_LABEL_MAX_SIZE_MM, QR_LABEL_MIN_SIZE_MM, QR_LABEL_SIZE_STORAGE_KEY, QR_LABEL_OFFSET_X_STORAGE_KEY, QR_LABEL_OFFSET_Y_STORAGE_KEY,
  QR_LABEL_OFFSET_MIN_MM, QR_LABEL_OFFSET_MAX_MM, parseQrLabelOffsetMm, qrLabelPositionFits, type QrLabelFormat, type QrLabelPrintSettings } from "@/lib/qr-label-print-model";
import { QR_LABEL_BATCH_MAX, qrLabelPrintSnapshotChanged, qrLabelSortTableNo, sortQrLabelPrintItems, type QrLabelPrintItem } from "@/lib/qr-label-print-job";
import QrLabelArtwork from "./QrLabelArtwork";
import QrLabelPrintDocument from "./QrLabelPrintDocument";

const qrLabelSizeListeners = new Set<() => void>();

function subscribeQrLabelSize(onStoreChange: () => void) {
  qrLabelSizeListeners.add(onStoreChange);
  window.addEventListener("storage", onStoreChange);
  try { restoreQrLabelSize(localStorage); } catch { /* Use the default while browser storage is unavailable. */ }
  return () => {
    qrLabelSizeListeners.delete(onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function getQrLabelSizeSnapshot() {
  try { return parseQrLabelSizeMm(localStorage.getItem(QR_LABEL_SIZE_STORAGE_KEY)); }
  catch { return QR_LABEL_DEFAULT_SIZE_MM; }
}

function getQrLabelSizeServerSnapshot() {
  return QR_LABEL_DEFAULT_SIZE_MM;
}

function getOffsetSnapshot(key: string) {
  try { return parseQrLabelOffsetMm(localStorage.getItem(key)); } catch { return 0; }
}
const getOffsetXSnapshot = () => getOffsetSnapshot(QR_LABEL_OFFSET_X_STORAGE_KEY);
const getOffsetYSnapshot = () => getOffsetSnapshot(QR_LABEL_OFFSET_Y_STORAGE_KEY);
const getOffsetServerSnapshot = () => 0;

type SelectedCode = { qrCodeId: number; managementNumber: string; tableNo: string | null; preparationTableNo?: string | null };
type LabelCode = Omit<QrLabelPrintItem, "qrDataUrl"> & { qrDataUrl: string };
type BatchResponse = { success: boolean; codes?: LabelCode[]; settings?: QrLabelPrintSettings; affectedQrCodeIds?: number[]; message?: string };
type Snapshot = { items: LabelCode[]; settings: QrLabelPrintSettings };
type Props = { selectedCodes: readonly SelectedCode[]; onClose: () => void };

function displayTable(code: Pick<SelectedCode, "tableNo" | "preparationTableNo">) {
  if (code.preparationTableNo && code.tableNo) return `현재 ${code.tableNo}T · 교체 예정 ${code.preparationTableNo}T`;
  if (code.preparationTableNo) return `교체 예정 ${code.preparationTableNo}T`;
  return code.tableNo ? `${code.tableNo}T` : "미연결";
}

export default function QrCodeLabelPrintModal({ selectedCodes, onClose }: Props) {
  const [items, setItems] = useState<LabelCode[]>([]);
  const [settings, setSettings] = useState<QrLabelPrintSettings | null>(null);
  const storedQrSizeMm = useSyncExternalStore(subscribeQrLabelSize, getQrLabelSizeSnapshot, getQrLabelSizeServerSnapshot);
  const [qrSizeOverride, setQrSizeOverride] = useState<number | null>(null);
  const qrSizeMm = qrSizeOverride ?? storedQrSizeMm;
  const [qrSizeDraft, setQrSizeDraft] = useState<string | null>(null);
  const qrSizeInput = qrSizeDraft ?? String(qrSizeMm);
  const [qrSizeStorageWarning, setQrSizeStorageWarning] = useState("");
  const storedX = useSyncExternalStore(subscribeQrLabelSize, getOffsetXSnapshot, getOffsetServerSnapshot);
  const storedY = useSyncExternalStore(subscribeQrLabelSize, getOffsetYSnapshot, getOffsetServerSnapshot);
  const [offsetOverride, setOffsetOverride] = useState<{ x: number; y: number } | null>(null);
  const offsetX = offsetOverride?.x ?? storedX;
  const offsetY = offsetOverride?.y ?? storedY;
  const [offsetStorageWarning, setOffsetStorageWarning] = useState("");
  const [loadedPrintIds, setLoadedPrintIds] = useState<Set<number>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [printRequested, setPrintRequested] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const orderedItems = useMemo(() => sortQrLabelPrintItems(items), [items]);
  const printDataById = useRef(new Map<number, string>());
  useLayoutEffect(() => { printDataById.current = new Map(orderedItems.map(item => [item.qrCodeId, item.qrDataUrl])); }, [orderedItems]);
  const format: QrLabelFormat = "QR_ONLY";
  const parsedQrSizeInput = parseQrLabelSizeInput(qrSizeInput);
  const qrSizeInputValid = parsedQrSizeInput !== null;
  const allImagesReady = orderedItems.length > 0 && loadedPrintIds.size === orderedItems.length;
  const canPrint = Boolean(settings && qrSizeInputValid && orderedItems.length > 0 && allImagesReady && !loading && !error && !printRequested);
  const clippingRisk = !qrLabelPositionFits(qrSizeMm, offsetX, offsetY);

  const saveOffsets = (x: number, y: number) => {
    setOffsetStorageWarning("");
    try {
      localStorage.setItem(QR_LABEL_OFFSET_X_STORAGE_KEY, String(x));
      localStorage.setItem(QR_LABEL_OFFSET_Y_STORAGE_KEY, String(y));
      setOffsetOverride(null);
      qrLabelSizeListeners.forEach(listener => listener());
    } catch {
      setOffsetOverride({ x, y });
      setOffsetStorageWarning("브라우저 저장소를 사용할 수 없어 위치를 이번 창에서만 유지합니다.");
    }
  };

  const saveQrSize = (size: number) => {
    setQrSizeDraft(null);
    setQrSizeStorageWarning("");
    try {
      rememberQrLabelSize(localStorage, size);
      setQrSizeOverride(null);
      qrLabelSizeListeners.forEach(listener => listener());
    } catch {
      setQrSizeOverride(size);
      setQrSizeStorageWarning("브라우저 저장소를 사용할 수 없어 크기를 이번 창에서만 유지합니다.");
    }
  };

  const loadSnapshot = async (): Promise<Snapshot> => {
    const ids = selectedCodes.map(code => code.qrCodeId);
    if (ids.length > QR_LABEL_BATCH_MAX) throw new Error(`한 번에 최대 ${QR_LABEL_BATCH_MAX}장까지 인쇄할 수 있습니다. 선택을 줄여 주세요.`);
    if (new Set(ids).size !== ids.length) throw new Error("선택 목록에 중복 QR이 있어 인쇄를 중단했습니다. 선택을 다시 확인해 주세요.");

    const response = await fetch(`/api/admin/qr-codes/labels?ids=${ids.join(",")}`, { cache: "no-store", credentials: "same-origin" });
    const result = await readJsonResponse<BatchResponse>(response, response.url, "QR batch label data");
    if (!response.ok || !result.success) {
      const affectedIds = result.affectedQrCodeIds?.length ? result.affectedQrCodeIds : ids;
      const managementNumbers = affectedIds.map(id => selectedCodes.find(code => code.qrCodeId === id)?.managementNumber ?? `QR #${id}`);
      throw new Error(`${result.message ?? "전체 QR 상태를 검증하지 못했습니다."} 대상: ${managementNumbers.join(", ")}`);
    }
    if (!isQrLabelPrintSettings(result.settings) || !Array.isArray(result.codes)) throw new Error("저장된 인쇄 설정 또는 QR 응답이 유효하지 않아 전체 인쇄를 중단했습니다.");
    const freshItems = sortQrLabelPrintItems(result.codes);
    const returnedIds = new Set(freshItems.map(item => item.qrCodeId));
    if (returnedIds.size !== ids.length || ids.some(id => !returnedIds.has(id))
      || freshItems.some(item => !["UNUSED", "IN_USE", "LOCKED"].includes(item.status) || !item.qrDataUrl.startsWith("data:image/png;base64,"))) {
      throw new Error("선택 QR 전체가 유효하게 조회되지 않아 인쇄를 중단했습니다. 대상을 다시 선택해 주세요.");
    }
    const settingsResult = result.settings;
    return { items: freshItems, settings: settingsResult };
  };

  useEffect(() => {
    let active = true;
    void loadSnapshot().then(snapshot => {
      if (!active) return;
      setItems(snapshot.items);
      setSettings(snapshot.settings);
    }).catch(value => { if (active) setError(value instanceof Error ? value.message : "인쇄 정보를 불러오지 못했습니다."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // The selection is frozen while this modal is open; only the explicit recheck uses current server state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!printRequested || !allImagesReady || !settings) return;
    const afterPrint = () => setPrintRequested(false);
    window.addEventListener("afterprint", afterPrint, { once: true });
    const timer = window.setTimeout(() => window.print(), 100);
    return () => { window.clearTimeout(timer); window.removeEventListener("afterprint", afterPrint); };
  }, [printRequested, allImagesReady, settings]);

  useEffect(() => {
    if (loading || !orderedItems.length || allImagesReady || error) return;
    const timer = window.setTimeout(() => setError("QR 이미지를 준비하지 못했습니다. 창을 닫고 다시 시도해 주세요."), 15000);
    return () => window.clearTimeout(timer);
  }, [loading, orderedItems, allImagesReady, error]);

  const markImageLoaded = (qrCodeId: number, qrDataUrl: string) => setLoadedPrintIds(current => {
    if (printDataById.current.get(qrCodeId) !== qrDataUrl) return current;
    if (current.has(qrCodeId)) return current;
    const next = new Set(current);
    next.add(qrCodeId);
    return next;
  });

  const markImageFailed = (qrCodeId: number, qrDataUrl: string) => {
    if (printDataById.current.get(qrCodeId) !== qrDataUrl) return;
    setLoadedPrintIds(current => { const next = new Set(current); next.delete(qrCodeId); return next; });
    setPrintRequested(false);
    setError("QR 이미지를 준비하지 못했습니다. 창을 닫고 다시 시도해 주세요.");
  };

  const handlePrint = async () => {
    if (clippingRisk && !window.confirm("현재 QR 크기와 위치 설정에서는 일부가 잘릴 수 있습니다. 그래도 인쇄하시겠습니까?")) return;
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const latest = await loadSnapshot();
      if (settings && qrLabelPrintSnapshotChanged(orderedItems, latest.items, settings, latest.settings)) {
        const previousById = new Map(orderedItems.map(item => [item.qrCodeId, item]));
        const stillDecoded = new Set(latest.items.filter(item => loadedPrintIds.has(item.qrCodeId)
          && previousById.get(item.qrCodeId)?.qrDataUrl === item.qrDataUrl).map(item => item.qrCodeId));
        setItems(latest.items);
        setSettings(latest.settings);
        setLoadedPrintIds(stillDecoded);
        setMessage("미리보기 이후 QR 상태, 테이블 연결 또는 인쇄 설정이 변경되어 최신 내용으로 갱신했습니다. 전체 목록을 확인한 뒤 다시 인쇄해 주세요.");
        return;
      }
      if (!allImagesReady) throw new Error("전체 QR 이미지 렌더링이 끝나지 않아 인쇄를 시작할 수 없습니다.");
      setPrintRequested(true);
    } catch (value) {
      setError(value instanceof Error ? value.message : "인쇄 직전 전체 QR을 다시 확인하지 못했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const currentAssignments = orderedItems.filter(item => item.tableNo && !item.preparationTableNo).length;
  const preparedAssignments = orderedItems.filter(item => item.preparationTableNo).length;
  const tableCounts = new Map<string, number>();
  for (const item of orderedItems) {
    const tableNo = qrLabelSortTableNo(item);
    if (tableNo) tableCounts.set(tableNo, (tableCounts.get(tableNo) ?? 0) + 1);
  }
  const duplicateTableNumbers = [...tableCounts].filter(([, count]) => count > 1).map(([tableNo]) => tableNo);

  return <>
    <QrLabelPrintDocument format={format} items={orderedItems} qrSizeMm={qrSizeMm} xOffsetMm={offsetX}
      yOffsetMm={offsetY} onImageLoad={markImageLoaded} onImageError={markImageFailed} />
    <div className="qr-no-print fixed inset-0 z-[110] flex items-end justify-center bg-slate-950/45 p-0 sm:items-center sm:p-4"
      onMouseDown={event => { if (event.target === event.currentTarget && !loading && !printRequested) onClose(); }}>
      <section aria-label="라벨 프린터 인쇄" aria-modal="true" className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:max-w-xl sm:rounded-2xl" role="dialog">
        <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-bold">라벨 프린터 인쇄</h2>
          <button aria-label="닫기" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" disabled={loading || printRequested} onClick={onClose} type="button">✕</button></div>
        {loading && <p className="py-8 text-center text-sm text-slate-500">선택 QR 전체와 인쇄 설정을 확인하고 있습니다.</p>}
        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
        {message && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">{message}</p>}
        {!loading && settings && orderedItems.length > 0 && <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-slate-500">선택 QR / 출력 라벨</dt><dd className="font-semibold">{orderedItems.length}개 / {orderedItems.length}장</dd>
            <dt className="text-slate-500">용지</dt><dd>40 × 40 mm</dd>
            <dt className="text-slate-500">QR 크기</dt><dd>
              <div className="flex items-center gap-2">
                <button aria-label="QR 크기 1mm 줄이기" className="size-9 rounded-lg border text-lg font-semibold disabled:opacity-40" disabled={qrSizeMm <= QR_LABEL_MIN_SIZE_MM} onClick={() => saveQrSize(Math.max(QR_LABEL_MIN_SIZE_MM, qrSizeMm - 1))} type="button">−</button>
                <input aria-label="QR 크기(mm)" className="w-20 rounded-lg border border-slate-300 px-2 py-2 text-center" inputMode="numeric" max={QR_LABEL_MAX_SIZE_MM} min={QR_LABEL_MIN_SIZE_MM} onBlur={() => { if (!qrSizeInputValid) setQrSizeDraft(null); }} onChange={event => {
                  const value = event.target.value;
                  setQrSizeDraft(value);
                  const parsed = parseQrLabelSizeInput(value);
                  if (parsed !== null) saveQrSize(parsed);
                }} onKeyDown={event => { if ([".", ",", "e", "E", "+", "-"].includes(event.key)) event.preventDefault(); }} step={1} type="number" value={qrSizeInput} />
                <span>mm</span>
                <button aria-label="QR 크기 1mm 늘리기" className="size-9 rounded-lg border text-lg font-semibold disabled:opacity-40" disabled={qrSizeMm >= QR_LABEL_MAX_SIZE_MM} onClick={() => saveQrSize(Math.min(QR_LABEL_MAX_SIZE_MM, qrSizeMm + 1))} type="button">+</button>
              </div>
              {!qrSizeInputValid && <span className="mt-1 block text-xs text-red-700">20–40 사이의 정수만 입력할 수 있습니다.</span>}
              {qrSizeStorageWarning && <span className="mt-1 block text-xs text-amber-800">{qrSizeStorageWarning}</span>}
            </dd>
            <dt className="self-center text-slate-500"><label htmlFor="qr-label-offset-x">가로 위치</label></dt><dd className="min-w-0">
              <div className="flex items-center gap-2"><input id="qr-label-offset-x" className="min-w-0 flex-1" type="range" min={QR_LABEL_OFFSET_MIN_MM} max={QR_LABEL_OFFSET_MAX_MM} step={0.5} value={offsetX} onChange={event => saveOffsets(Number(event.target.value), offsetY)} /><output className="w-16 shrink-0 text-right tabular-nums">{offsetX > 0 ? "+" : ""}{offsetX.toFixed(1)}mm</output></div>
            </dd>
            <dt className="self-center text-slate-500"><label htmlFor="qr-label-offset-y">세로 위치</label></dt><dd className="min-w-0">
              <div className="flex items-center gap-2"><input id="qr-label-offset-y" className="min-w-0 flex-1" type="range" min={QR_LABEL_OFFSET_MIN_MM} max={QR_LABEL_OFFSET_MAX_MM} step={0.5} value={offsetY} onChange={event => saveOffsets(offsetX, Number(event.target.value))} /><output className="w-16 shrink-0 text-right tabular-nums">{offsetY > 0 ? "+" : ""}{offsetY.toFixed(1)}mm</output></div>
              <button className="mt-2 rounded-lg border px-3 py-1.5 text-xs" onClick={() => saveOffsets(0, 0)} type="button">위치 초기화</button>
              <span className="mt-1 block text-xs text-slate-500">음수는 왼쪽·위, 양수는 오른쪽·아래로 이동합니다. 이 브라우저에 저장됩니다.</span>
              {offsetStorageWarning && <span className="mt-1 block text-xs text-amber-800">{offsetStorageWarning}</span>}
            </dd>
            <dt className="text-slate-500">출력 형식</dt><dd>QR코드만</dd>
            <dt className="text-slate-500">출력 순서</dt><dd>테이블 번호 오름차순 · 미연결 QR은 마지막</dd>
          </dl>
          {clippingRisk && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">현재 QR 크기와 위치 설정에서는 일부가 잘릴 수 있습니다. QR 크기나 위치를 조절해 주세요.</p>}
          {currentAssignments > 0 && preparedAssignments > 0 && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">현재 연결 QR과 교체 준비 QR이 함께 선택되어 있습니다. 각 행의 구분을 확인해 주세요.</p>}
          {duplicateTableNumbers.length > 0 && <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">같은 테이블에 여러 QR이 선택된 경우 관리번호순으로 인쇄합니다: {duplicateTableNumbers.map(value => `${value}T`).join(", ")}</p>}
          <div className="mt-3 max-h-48 overflow-y-auto rounded-lg border" aria-label="인쇄 순서">
            {orderedItems.map((item, index) => <div className="flex items-center justify-between gap-3 border-b px-3 py-2 text-sm last:border-b-0" key={item.qrCodeId}>
              <span className="min-w-0"><strong className="mr-2 text-slate-500">{index + 1}.</strong><strong>{item.managementNumber}</strong></span>
              <span className="shrink-0 text-slate-600">{displayTable(item)}</span>
            </div>)}
          </div>
          {orderedItems[0] && <div className="mt-4 flex justify-center overflow-hidden rounded-xl border bg-slate-50 p-3"><QrLabelArtwork format={format} qrDataUrl={orderedItems[0].qrDataUrl}
            qrSizeMm={qrSizeMm} xOffsetMm={offsetX} yOffsetMm={offsetY} preview centerPreview /></div>}
          <p className="mt-3 text-xs text-slate-500">인쇄 창에서 Xprinter XP-TT437B를 선택하고 용지 40×40mm, 배율 100%, 여백 없음으로 설정하세요.</p>
        </>}
        <div className="mt-5 flex justify-end gap-2"><button className="rounded-lg border px-4 py-2 text-sm" disabled={loading || printRequested} onClick={onClose} type="button">취소</button>
          <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={!canPrint} onClick={() => void handlePrint()} type="button">
            {loading ? "상태 확인 중…" : printRequested ? "인쇄 창 여는 중…" : `${orderedItems.length}장 인쇄`}</button></div>
      </section>
    </div>
  </>;
}
