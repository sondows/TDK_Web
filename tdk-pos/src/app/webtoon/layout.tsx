import type { ReactNode } from "react";
import QrCustomerLanguageProvider from "@/app/qr/QrCustomerLanguageProvider";

export default function WebtoonLayout({ children }: { children: ReactNode }) {
  return <QrCustomerLanguageProvider>{children}</QrCustomerLanguageProvider>;
}
