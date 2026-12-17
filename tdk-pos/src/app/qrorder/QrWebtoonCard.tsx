"use client";

import Image from "next/image";

export type QrWebtoonCardData = {
  id: string;
  title: string;
  thumbnailUrl: string | null;
};

export default function QrWebtoonCard({ card, onOpen }: { card: QrWebtoonCardData; onOpen: (card: QrWebtoonCardData) => void }) {
  return <button aria-label={card.title} className="block min-w-0 w-full bg-white text-left" onClick={() => onOpen(card)} type="button">
    <span className="mb-2 grid min-h-9 grid-cols-[24px_minmax(0,1fr)_24px] items-center gap-2 rounded-[10px] bg-[#DFE8F2] px-2 py-1">
      <svg aria-hidden="true" className="size-5 justify-self-start" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M12 6c-2-2-5-2.5-9-1.5v13c4-1 7-.5 9 1.5m0-13c2-2 5-2.5 9-1.5v13c-4-1-7-.5-9 1.5m0-13v13" /></svg>
      <span className="min-w-0 break-words text-center font-bold">{card.title}</span>
      <svg aria-hidden="true" className="size-5 justify-self-end" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
    </span>
    <span className="relative block aspect-[16/10] w-full bg-white">
      {card.thumbnailUrl && <Image alt="" className="object-contain" fill loading="lazy" sizes="(max-width: 640px) 100vw, 640px" src={card.thumbnailUrl} unoptimized />}
    </span>
  </button>;
}
