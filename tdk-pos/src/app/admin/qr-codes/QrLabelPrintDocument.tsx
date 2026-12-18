"use client";

import { createPortal } from "react-dom";
import { qrLabelPrintCss, type QrLabelFormat } from "@/lib/qr-label-print-model";
import type { QrLabelPrintItem } from "@/lib/qr-label-print-job";
import QrLabelArtwork from "./QrLabelArtwork";

export default function QrLabelPrintDocument({ format, items, qrSizeMm, xOffsetMm, yOffsetMm, onImageLoad, onImageError }: {
  format: QrLabelFormat;
  items: readonly QrLabelPrintItem[];
  qrSizeMm: number;
  xOffsetMm: number;
  yOffsetMm: number;
  onImageLoad: (qrCodeId: number, qrDataUrl: string) => void;
  onImageError: (qrCodeId: number, qrDataUrl: string) => void;
}) {
  if (typeof document === "undefined" || !items.length) return null;
  return createPortal(<>
    <style>{qrLabelPrintCss(format, true, qrSizeMm)}</style>
    <div className="qr-label-print-root qr-label-print-job">
      {items.map(item => <div className="qr-label-print-job-page" key={`${item.qrCodeId}:${item.status}:${item.tableNo}:${item.preparationTableNo}:${item.qrDataUrl}`}>
        <QrLabelArtwork format={format} qrDataUrl={item.qrDataUrl} tableNo={item.preparationTableNo || item.tableNo} qrSizeMm={qrSizeMm}
          xOffsetMm={xOffsetMm} yOffsetMm={yOffsetMm} onImageLoad={() => onImageLoad(item.qrCodeId, item.qrDataUrl)}
          onImageError={() => onImageError(item.qrCodeId, item.qrDataUrl)} />
      </div>)}
    </div>
  </>, document.body);
}
