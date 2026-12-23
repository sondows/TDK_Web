"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { qrText, type QrCopyKey } from "@/lib/qr-copy";
import type { QrLocale } from "@/lib/qr-customer-language";

type Turn = { id: string; question: string; answer?: string; error?: QrCopyKey };
const errorCopy: Record<string, QrCopyKey> = {
  AI_AUTH_REQUIRED: "aiSessionExpired",
  AI_REPLY_UNCONFIRMED: "aiReplyUnconfirmed",
  AI_UNAVAILABLE: "aiUnavailable",
  AI_BILLING_UNAVAILABLE: "aiBillingUnavailable",
  AI_COST_LIMIT_REACHED: "aiCostLimitReached",
  AI_COST_LIMIT_UNAVAILABLE: "aiUnavailable",
  ACCESS_QUESTION_LIMIT: "aiLimitReached",
  QUESTION_TOO_LONG: "aiQuestionTooLong",
};

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
}

export default function QrAiAssistant({ locale, previewMode }: { locale: QrLocale; previewMode: boolean }) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const conversation = useRef<string>(null);
  const sending = useRef(false);
  const followLatest = useRef(true);
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    const viewport = window.visualViewport;
    const syncVisibleViewport = () => {
      panel.style.setProperty("--qr-ai-viewport-height", `${viewport?.height ?? window.innerHeight}px`);
      panel.style.setProperty("--qr-ai-viewport-top", `${viewport?.offsetTop ?? 0}px`);
    };
    syncVisibleViewport();
    viewport?.addEventListener("resize", syncVisibleViewport);
    viewport?.addEventListener("scroll", syncVisibleViewport);
    window.addEventListener("resize", syncVisibleViewport);
    return () => {
      viewport?.removeEventListener("resize", syncVisibleViewport);
      viewport?.removeEventListener("scroll", syncVisibleViewport);
      window.removeEventListener("resize", syncVisibleViewport);
    };
  }, []);

  useEffect(() => {
    const log = transcript.current;
    if (log && dialog.current?.open && followLatest.current) log.scrollTop = log.scrollHeight;
  }, [turns]);

  function open() {
    const panel = dialog.current;
    if (!panel || panel.open) return;
    panel.showModal();
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = draft.trim();
    if (!question || sending.current || previewMode || !dialog.current?.open) return;
    sending.current = true;
    followLatest.current = true;
    const id = newId();
    const conversationId = conversation.current ??= newId();
    setDraft("");
    setPending(true);
    setTurns(previous => [...previous, { id, question }]);
    let outcome: Pick<Turn, "answer" | "error">;
    try {
      const response = await fetch("/api/qr/ai-assistant", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, language: locale, idempotencyKey: id, conversationId }),
      });
      const result = await response.json() as { success?: boolean; answer?: string; code?: string };
      outcome = response.ok && result.success && typeof result.answer === "string" && result.answer.trim()
        ? { answer: result.answer }
        : { error: typeof result.code === "string" && Object.hasOwn(errorCopy, result.code) ? errorCopy[result.code] : "genericError" };
    } catch {
      outcome = { error: "aiReplyUnconfirmed" };
    }
    if (outcome.error === "aiSessionExpired") {
      conversation.current = null;
      setTurns([{ id, question, ...outcome }]);
    } else {
      setTurns(previous => previous.map(turn => turn.id === id ? { ...turn, ...outcome } : turn));
    }
    setPending(false);
    sending.current = false;
  }

  return <>
    <section aria-label={qrText(locale, "aiAssistant")} className="relative z-10 mx-auto w-full max-w-2xl border-b border-slate-200 bg-transparent py-1">
      <button aria-haspopup="dialog" className="flex min-h-10 w-full items-center justify-center px-3 py-1 text-center text-[17px] font-semibold text-slate-700" disabled={previewMode} onClick={open} type="button">
        <span className="inline-flex min-w-0 max-w-full items-center justify-center gap-1.5">
          <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-blue-600" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M12 3v2m-7 4h14v9H5zM9 12h.01M15 12h.01M9 16h6M5 9 3.5 7.5M19 9l1.5-1.5" /></svg>
          <span>{qrText(locale, "aiAssistant")}</span>
          <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6" /></svg>
        </span>
      </button>
    </section>
    {!previewMode && <dialog aria-labelledby={title} className="fixed inset-x-0 m-0 max-h-none w-screen max-w-none overflow-hidden border-0 bg-white p-0 text-slate-900 shadow-none backdrop:bg-transparent" ref={dialog} style={{ height: "var(--qr-ai-viewport-height, 100dvh)", top: "var(--qr-ai-viewport-top, 0px)" }} tabIndex={-1}>
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 pb-1 pt-[max(0.25rem,env(safe-area-inset-top))]">
          <h2 className="text-lg font-bold" id={title}>{qrText(locale, "aiAssistant")}</h2>
          <button aria-label={qrText(locale, "close")} className="grid size-11 shrink-0 place-items-center rounded-full text-slate-700 hover:bg-slate-100" onClick={() => dialog.current?.close()} type="button">
            <svg aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2.5" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </header>
        <div aria-labelledby={title} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4" onScroll={event => {
          const log = event.currentTarget;
          followLatest.current = log.scrollHeight - log.scrollTop - log.clientHeight <= 56;
        }} ref={transcript} role="log">
          {turns.map(turn => <div className="space-y-2 text-sm" key={turn.id}>
            <p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-2xl bg-blue-50 px-3 py-2 [overflow-wrap:anywhere]"><span className="sr-only">{qrText(locale, "aiYourQuestion")} </span>{turn.question}</p>
            {turn.answer && <p className="w-fit max-w-[90%] whitespace-pre-wrap rounded-2xl bg-slate-100 px-3 py-2 [overflow-wrap:anywhere]">{turn.answer}</p>}
            {turn.error && <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900" role="alert">{qrText(locale, turn.error)}</p>}
            {!turn.answer && !turn.error && <p className="px-3 text-slate-600">{qrText(locale, "aiWaiting")}</p>}
          </div>)}
        </div>
        <form className="flex shrink-0 items-end gap-2 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" onSubmit={send}>
          <textarea aria-label={qrText(locale, "aiQuestion")} className="max-h-32 min-h-11 min-w-0 flex-1 resize-y rounded-xl border border-slate-300 px-3 py-2 text-base" onChange={event => setDraft(event.target.value)} placeholder={qrText(locale, "aiQuestion")} rows={2} value={draft} />
          <button className="min-h-11 shrink-0 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white disabled:bg-slate-200 disabled:text-slate-600" disabled={pending || !draft.trim()} type="submit">{qrText(locale, "aiSend")}</button>
        </form>
      </div>
    </dialog>}
  </>;
}
