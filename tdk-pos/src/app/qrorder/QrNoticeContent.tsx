"use client";

import Link from "next/link";
import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import { qrText, type QrCopyKey } from "@/lib/qr-copy";

const messages: Record<string, QrCopyKey> = { unavailable:"qrUnavailable", "service-unavailable":"qrServiceUnavailable", "join-required":"joinRequired", "invite-invalid":"inviteInvalid", "invite-full":"inviteFull" };
export default function QrNoticeContent({ notice }: { notice: string }) {
  const { locale } = useQrCustomerLanguage();
  return <main className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center bg-slate-50 p-6 text-center text-slate-900"><h1 className="text-xl font-black">TDKON ORDER</h1><p className="mt-4 text-slate-600">{qrText(locale, Object.hasOwn(messages, notice) ? messages[notice] : "pageMissing")}</p><Link className="mt-6 rounded-xl bg-blue-700 px-5 py-3 font-bold text-white" href="/qr">{qrText(locale, "viewMenu")}</Link></main>;
}
