"use client";
/* eslint-disable @next/next/no-img-element -- direct requests preserve image no-store revocation semantics. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import { readJsonResponse } from "@/lib/api-response";

type PublicList = { settings: { title: string; columns: 1 | 2 }; webtoons: Array<{ id: string; slug: string; title: string; thumbnailUrl: string | null }> };
export default function WebtoonPublicList() {
  const { locale, openLanguageSettings } = useQrCustomerLanguage(); const [data, setData] = useState<PublicList | null>(null);
  useEffect(() => { const path = `/api/webtoons?locale=${encodeURIComponent(locale)}`; const controller = new AbortController(); fetch(path, { cache: "no-store", signal: controller.signal }).then(response => response.ok ? readJsonResponse<PublicList>(response, path, "public-webtoon-list") : null).then(result => { if (result) setData(result); }).catch(() => undefined); return () => controller.abort(); }, [locale]);
  return <main className="min-h-svh bg-white px-4 py-8 text-slate-900"><header className="mx-auto mb-6 flex max-w-3xl items-center justify-between gap-3"><h1 className="text-2xl font-bold">{data?.settings.title ?? "Webtoon"}</h1><button aria-label="Change language" className="rounded-full border p-3" onClick={openLanguageSettings} type="button">文</button></header><div className={`mx-auto grid max-w-3xl gap-4 ${data?.settings.columns === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
    {data?.webtoons.map(item => <Link className="overflow-hidden rounded-2xl border border-slate-200" href={`/webtoon/${item.slug}`} key={item.id}><div className="break-words px-2 py-2 text-center font-bold">{item.title}</div>{item.thumbnailUrl ? <img alt="" className="aspect-[16/10] w-full object-cover" src={item.thumbnailUrl} /> : <div className="aspect-[16/10] bg-slate-100" />}</Link>)}
  </div>{data && data.webtoons.length === 0 && <p className="mx-auto max-w-3xl text-slate-500">No public webtoons.</p>}</main>;
}
