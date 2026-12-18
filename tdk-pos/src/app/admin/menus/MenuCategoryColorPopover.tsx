"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { getMenuCategoryTabStyles, MENU_CATEGORY_TAB_PALETTE, normalizeMenuCategoryTabColor } from "@/lib/menu-category-tab-color";

const viewportMargin = 12;
const anchorGap = 8;

export default function MenuCategoryColorPopover({ id, anchor, name, savedColor, busy, error, onClose, onSave }: {
  id: string;
  anchor: HTMLButtonElement;
  name: string;
  savedColor: string | null;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (color: string | null) => Promise<boolean>;
}) {
  const [draftColor, setDraftColor] = useState(savedColor);
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const normalized = normalizeMenuCategoryTabColor(draftColor);
  const invalid = draftColor !== null && normalized === null;
  const preview = getMenuCategoryTabStyles(invalid ? savedColor : normalized, true);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const content = contentRef.current;
    if (!panel || !content) return;
    const viewport = window.visualViewport;
    const scroller = anchor.closest("[data-admin-main]");
    const position = () => {
      if (!panel.matches(":popover-open")) return;
      const rect = anchor.getBoundingClientRect();
      const bounds = scroller?.getBoundingClientRect();
      const viewTop = viewport?.offsetTop ?? 0;
      const viewBottom = viewTop + (viewport?.height ?? window.innerHeight);
      const viewLeft = viewport?.offsetLeft ?? 0;
      const viewRight = viewLeft + (viewport?.width ?? document.documentElement.clientWidth);
      if (rect.bottom <= Math.max(viewTop, bounds?.top ?? viewTop) ||
          rect.top >= Math.min(viewBottom, bounds?.bottom ?? viewBottom)) {
        panel.hidePopover();
        return;
      }
      const width = Math.min(400, viewRight - viewLeft - viewportMargin * 2);
      panel.style.width = `${width}px`;
      const height = content.offsetHeight + (panel.offsetHeight - panel.clientHeight);
      const below = Math.max(0, viewBottom - viewportMargin - rect.bottom - anchorGap);
      const above = Math.max(0, rect.top - anchorGap - viewTop - viewportMargin);
      const opensBelow = height <= below || below >= above;
      panel.style.maxHeight = `${opensBelow ? below : above}px`;
      panel.style.top = `${opensBelow ? rect.bottom + anchorGap : rect.top - anchorGap - Math.min(height, above)}px`;
      panel.style.left = `${Math.max(viewLeft + viewportMargin, Math.min(rect.right - width, viewRight - viewportMargin - width))}px`;
    };

    if (!panel.matches(":popover-open")) panel.showPopover();
    position();
    const observer = new ResizeObserver(position);
    observer.observe(content);
    document.addEventListener("scroll", position, { capture: true, passive: true });
    window.addEventListener("resize", position);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      observer.disconnect();
      document.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [anchor]);

  return <div aria-label={`${name} 탭 색상`} className="fixed inset-auto m-0 overflow-auto rounded-xl border border-slate-200 bg-white text-slate-800 shadow-xl"
    id={id} onBeforeToggle={event => { if (event.newState === "closed") onClose(); }} popover="auto" ref={panelRef} role="dialog">
    <div className="space-y-3 p-3" ref={contentRef}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold">탭 색상</h3>
        <button className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
          onClick={() => panelRef.current?.hidePopover()} type="button">닫기</button>
      </div>
      <div aria-label="색상 팔레트" className="flex flex-wrap gap-2" role="group">
        {MENU_CATEGORY_TAB_PALETTE.map(option => <button aria-label={`${option.name} ${option.hex}`} aria-pressed={normalized === option.hex}
          className={`size-9 rounded-full border-2 border-white shadow ring-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800 ${normalized === option.hex ? "ring-slate-800" : "ring-slate-300"}`}
          disabled={busy} key={option.hex} onClick={() => setDraftColor(option.hex)} style={{ backgroundColor: option.hex }} title={`${option.name} ${option.hex}`} type="button" />)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-2 text-xs font-semibold text-slate-600">사용자 HEX
          <input aria-invalid={invalid} className="w-20 font-mono text-sm text-slate-900 outline-none focus-visible:underline" disabled={busy}
            maxLength={7} onChange={event => setDraftColor(event.target.value)} placeholder="#RRGGBB" type="text" value={draftColor ?? ""} />
        </label>
        <input aria-label={`${name} 사용자 지정 탭 색상`} className="size-8 cursor-pointer rounded border-0 bg-transparent p-0" disabled={busy}
          onChange={event => setDraftColor(event.target.value)} type="color" value={preview.backgroundColor} />
        <button aria-pressed={draftColor === null} className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700"
          disabled={busy} onClick={() => setDraftColor(null)} type="button">기본색</button>
      </div>
      {invalid && <p className="text-xs text-red-700" role="status">탭 색상은 #RRGGBB 형식이어야 합니다.</p>}
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div aria-label={`${name} 탭 색상 미리보기`} className="min-w-0 break-words rounded-lg border border-slate-200 px-4 py-2 text-center text-sm font-bold" style={preview}>{name}</div>
        <button className="ml-auto min-h-10 rounded-lg bg-slate-800 px-4 text-sm font-bold text-white disabled:opacity-50"
          disabled={busy || invalid || normalized === savedColor} onClick={async () => {
            if (await onSave(normalized)) panelRef.current?.hidePopover();
          }} type="button">색상 저장</button>
      </div>
    </div>
  </div>;
}
