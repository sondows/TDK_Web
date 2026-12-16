import { readJsonResponse } from "@/lib/api-response";
import type { QrPromotionDiscount } from "@/lib/qr-promotion-preview-model";

export type QrPromotionPreview = { subtotal: number; discount: number; expectedTotal: number; discounts: QrPromotionDiscount[] };

export async function requestQrPromotionPreview(mode: "entrance" | "table", cart: unknown, signal: AbortSignal,
  context: { tableId: number; qrSessionId: number; visitKey: string } | null, fetcher: typeof fetch = fetch) {
  const response = await fetcher("/api/qr/promotion-preview", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, cart, ...(mode === "table" ? { context } : {}) }), signal, cache: "no-store" });
  if (response.status === 401 && mode === "table") return { status: "unauthorized" as const };
  if (response.status === 409 && mode === "table") return { status: "stale" as const };
  const data = await readJsonResponse(response, response.url, "예상 행사 할인") as QrPromotionPreview & { success?: boolean };
  if (!response.ok || !data.success || !Array.isArray(data.discounts) || !Number.isFinite(data.subtotal) ||
      !Number.isFinite(data.discount) || !Number.isFinite(data.expectedTotal)) throw new Error(`예상 할인 조회 실패 (HTTP ${response.status})`);
  return { status: "ok" as const, data };
}

export function isCurrentQrPromotionResponse(signal: AbortSignal, requestKey: string, current: { key: string; allowed: boolean }) {
  return !signal.aborted && current.allowed && current.key === requestKey;
}
