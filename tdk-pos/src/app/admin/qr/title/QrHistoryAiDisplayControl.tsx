"use client";

import { useState } from "react";
import { readJsonResponse } from "@/lib/api-response";
import type { QrTitleScreenId } from "@/lib/qr-title-model";

export default function QrHistoryAiDisplayControl({ initialValue, availabilityMessage, screenId, onEnabledChange }: { initialValue: boolean; availabilityMessage: string; screenId: QrTitleScreenId; onEnabledChange?: (enabled: boolean) => void }) {
  const [enabled, setEnabled] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const toggle = async () => {
    if (busy) return;
    const next = !enabled;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/admin/qr-title/screens/${screenId}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aiDisplay: next }),
      });
      const payload = await readJsonResponse(response, response.url, "AI 도우미 표시 저장") as { success?: boolean; aiDisplay?: boolean; message?: string };
      if (!response.ok || !payload.success || payload.aiDisplay !== next) throw new Error(payload.message ?? "AI 도우미 표시를 저장하지 못했습니다.");
      setEnabled(next);
      onEnabledChange?.(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "AI 도우미 표시를 저장하지 못했습니다.");
    } finally { setBusy(false); }
  };

  return <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
    <h2 className="text-sm font-bold text-slate-800">AI 도우미 표시</h2>
    <button aria-checked={enabled} aria-label="AI 도우미 표시" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60 ${enabled ? "bg-green-600" : "bg-slate-300"}`} disabled={busy} onClick={() => void toggle()} role="switch" type="button">
      <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-5" : ""}`} />
    </button>
    {enabled && <p className="w-full text-sm text-slate-600">{availabilityMessage}</p>}
    {error && <p className="w-full text-sm text-red-700" role="alert">{error}</p>}
  </section>;
}
