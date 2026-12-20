import Image from "next/image";
import { QR_LABEL_SHEET_MM, QR_LABEL_QR_SIZE_MM, type QrLabelFormat } from "@/lib/qr-label-print-model";

export default function QrLabelArtwork({ format, qrDataUrl, tableNo, qrSizeMm, xOffsetMm = 0, yOffsetMm = 0, preview = false, centerPreview = false, onImageLoad, onImageError }: {
  format: QrLabelFormat;
  qrDataUrl: string;
  tableNo?: string | null;
  qrSizeMm?: number;
  xOffsetMm?: number;
  yOffsetMm?: number;
  preview?: boolean;
  centerPreview?: boolean;
  onImageLoad?: () => void;
  onImageError?: () => void;
}) {
  const withTableNo = format === "TABLE_NO";
  const imageSize = qrSizeMm ?? QR_LABEL_QR_SIZE_MM[format];
  return <div className={`qr-label-print-root ${preview ? "qr-label-preview" : ""}`} style={{ width: `${QR_LABEL_SHEET_MM}mm`, height: `${QR_LABEL_SHEET_MM}mm`,
    boxSizing: "border-box", border: preview ? "1px dashed #cbd5e1" : 0, backgroundColor: "#fff",
    ...(centerPreview ? { display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" } : {}) }}>
    <div className={`qr-label-print-content ${withTableNo ? "qr-label-print-with-table" : "qr-label-print-only"}`}
      style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        gap: withTableNo ? "0.7mm" : 0, transform: `translate(${xOffsetMm}mm, ${yOffsetMm}mm)` }}>
      {qrDataUrl && <Image alt="QR 코드" className="qr-label-print-qr" height={800} onLoad={event => {
        if (event.currentTarget.naturalWidth > 0 && event.currentTarget.naturalHeight > 0) onImageLoad?.();
        else onImageError?.();
      }} onError={onImageError} src={qrDataUrl} unoptimized
        style={{ display: "block", flex: "none", objectFit: "contain", width: `${imageSize}mm`, height: `${imageSize}mm` }} width={800} />}
      {withTableNo && <strong className="qr-label-print-table" style={{ margin: 0, padding: 0, color: "#000", fontFamily: "Arial, sans-serif",
        fontSize: "2.4mm", fontWeight: 700, lineHeight: "2.8mm" }}>{tableNo ? `No.${tableNo}` : ""}</strong>}
    </div>
  </div>;
}
