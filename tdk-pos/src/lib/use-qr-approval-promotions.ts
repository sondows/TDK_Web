"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { readJsonResponse } from "@/lib/api-response";

export type QrApprovalPromotionInput = {
  qrOrderId: number;
  sessionId: number | null;
  contextSignature: string;
  pendingQuantities: Record<number, number>;
  items: Array<{ qrOrderItemId: number; menuId: number; qty: number; unitPrice: string | number }>;
};
export type QrApprovalPromotionLine = {
  promotionId: number;
  menuId: number;
  name: string;
  unitPrice: number;
  additionalDiscount: number;
};
export type QrApprovalPromotionState = {
  signature: string;
  status: "loading" | "ready" | "failed";
  lines: QrApprovalPromotionLine[];
};

export function qrApprovalPromotionSignature(input: QrApprovalPromotionInput) {
  return JSON.stringify([input.sessionId, input.contextSignature, input.pendingQuantities,
    input.items.map(item => [item.qrOrderItemId, item.menuId, item.qty, Number(item.unitPrice)])]);
}

export function useQrApprovalPromotions(inputs: readonly QrApprovalPromotionInput[]) {
  const inputKey = JSON.stringify(inputs.map(input => ({
    ...input,
    items: input.items.map(item => ({ ...item, unitPrice: Number(item.unitPrice) })),
  })));
  const stableInputs = useMemo(() => JSON.parse(inputKey) as QrApprovalPromotionInput[], [inputKey]);
  const [states, setStates] = useState<Map<number, QrApprovalPromotionState>>(() => new Map());
  const requests = useRef(new Map<number, { signature: string; controller: AbortController; timer: number | null }>());

  useEffect(() => {
    const activeSignatures = new Map(stableInputs.map(input => [input.qrOrderId, qrApprovalPromotionSignature(input)]));
    for (const [id, request] of requests.current) {
      if (activeSignatures.get(id) === request.signature) continue;
      request.controller.abort();
      if (request.timer !== null) window.clearTimeout(request.timer);
      requests.current.delete(id);
    }
    for (const input of stableInputs) {
      const signature = activeSignatures.get(input.qrOrderId)!;
      if (requests.current.get(input.qrOrderId)?.signature === signature) continue;
      if (input.items.every(item => item.qty === 0)) continue;
      const controller = new AbortController();
      const request = { signature, controller, timer: null as number | null };
      requests.current.set(input.qrOrderId, request);
      const quantities = Object.fromEntries(input.items.map(item => [item.qrOrderItemId, item.qty]));
      request.timer = window.setTimeout(async () => {
        try {
          const query = new URLSearchParams({ promotionOrderId: String(input.qrOrderId), quantities: JSON.stringify(quantities),
            pendingQuantities: JSON.stringify(input.pendingQuantities) });
          const url = `/api/pos/qr-table-orders?${query}`;
          const response = await fetch(url, { cache: "no-store", signal: controller.signal });
          const data = await readJsonResponse(response, url, "QR promotion preview") as { success?: boolean; preview?: QrApprovalPromotionLine[] };
          if (!response.ok || !data.success || !Array.isArray(data.preview)) throw new Error("QR promotion preview failed");
          if (requests.current.get(input.qrOrderId)?.signature !== signature) return;
          setStates(current => new Map(current).set(input.qrOrderId, { signature, status: "ready", lines: data.preview! }));
        } catch {
          if (controller.signal.aborted || requests.current.get(input.qrOrderId)?.signature !== signature) return;
          setStates(current => new Map(current).set(input.qrOrderId, { signature, status: "failed", lines: [] }));
        }
      }, 140);
    }
  }, [stableInputs]);

  useEffect(() => () => {
    for (const request of requests.current.values()) {
      request.controller.abort();
      if (request.timer !== null) window.clearTimeout(request.timer);
    }
    requests.current.clear();
  }, []);

  return useMemo(() => {
    const visible = new Map([...states].filter(([id]) => stableInputs.some(input => input.qrOrderId === id)));
    for (const input of stableInputs) {
      const signature = qrApprovalPromotionSignature(input);
      if (visible.get(input.qrOrderId)?.signature === signature) continue;
      visible.set(input.qrOrderId, { signature, status: input.items.every(item => item.qty === 0) ? "ready" : "loading", lines: [] });
    }
    return visible;
  }, [stableInputs, states]);
}
