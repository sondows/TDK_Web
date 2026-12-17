"use client";

import Image from "next/image";
import type { QrPublicNotice } from "@/lib/qr-notice-model";

export default function QrNoticeBlocks({ blocks }: { blocks: QrPublicNotice["blocks"] }) {
  return <div className="w-full space-y-3 text-left">{blocks.map(block => block.type === "image"
    ? <Image alt="" className="h-auto max-w-full" height={900} key={block.id} src={block.imageUrl} unoptimized width={1200} />
    : <p className={`whitespace-pre-wrap break-words text-slate-700 ${block.fontSize === "large" ? "text-lg" : block.fontSize === "medium" ? "text-base" : block.fontSize === "small" ? "text-sm" : block.style === "heading" ? "text-lg" : "text-sm"} leading-6 ${block.style === "heading" || block.bold ? "font-bold" : ""} ${block.highlight ? "rounded bg-amber-100 px-1" : ""} ${block.align === "center" ? "text-center" : block.align === "right" ? "text-right" : "text-left"}`} key={block.id}>{block.style === "bullet" && <span aria-hidden="true" className="mr-2">•</span>}{block.text}</p>)}</div>;
}
