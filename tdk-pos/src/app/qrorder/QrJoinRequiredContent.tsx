"use client";

import { useQrCustomerLanguage } from "@/app/qr/QrCustomerLanguageProvider";
import { qrText } from "@/lib/qr-copy";
export default function QrJoinRequiredContent() {
  const { locale } = useQrCustomerLanguage();
  return <section className="pt-28"><h1 className="text-xl font-black">TDKON ORDER</h1><h2 className="mt-8 text-lg font-extrabold">{qrText(locale, "tableInUse")}</h2><p className="mt-3 text-sm leading-6 text-slate-600">{qrText(locale, "tableJoinInfo")}</p></section>;
}
