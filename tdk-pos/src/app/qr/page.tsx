import type { Metadata } from "next";
import QrMenuClient from "./QrMenuClient";
import { emptyQrPublicTitleSettings, type QrPublicTitleSettings } from "@/lib/qr-title-model";
import { getQrOrderAiDisplay, getQrPublicTitleData } from "@/lib/qr-title-settings";
import { listPublicQrNotices } from "@/lib/qr-notices";
import type { QrPublicNotice } from "@/lib/qr-notice-model";
import { qrPageIcons } from "@/lib/qr-manifest";
import { getAiRuntimeSettings } from "@/lib/ai-settings";
import { shouldShowQrCustomerAiAssistant } from "@/lib/qr-home-ai-visibility";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  applicationName: "탑동김치찌개",
  description: "탑동김치찌개 QR 메뉴",
  manifest: "/qr/manifest.webmanifest?v=2",
  icons: qrPageIcons,
  appleWebApp: { capable: true, title: "탑동김치찌개", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export default async function QrMenuPage() {
  let initialTitleData: QrPublicTitleSettings = emptyQrPublicTitleSettings();
  let notices: QrPublicNotice[] = [];
  try { initialTitleData = await getQrPublicTitleData(); } catch { /* QR menu remains available without title settings. */ }
  try { notices = await listPublicQrNotices(); } catch { /* QR ordering remains available if notice migration is not installed yet. */ }
  const ai = await getAiRuntimeSettings().catch(() => null);
  const display = await getQrOrderAiDisplay().catch(() => false);
  const showAiAssistant = ai?.apiReady && (ai.customerPaidTestEnabled && ai.settings.orderEnabled && Boolean(ai.settings.orderModel) || shouldShowQrCustomerAiAssistant(
    display, ai.settings.orderEnabled, ai.settings.entranceEnabled, ai.orderAvailable,
  ));
  return <QrMenuClient initialTitleData={initialTitleData} notices={notices} showMenuOrderAiAssistant={showAiAssistant} />;
}
