import QrOrderHistory from "./QrOrderHistory";
import QrDevTestBadge from "./QrDevTestBadge";
import { emptyQrPublicTitleSettings } from "@/lib/qr-title-model";
import { getQrHistoryAiDisplay, getQrScreenTitleData } from "@/lib/qr-title-settings";
import { getAiRuntimeSettings } from "@/lib/ai-settings";
import { shouldShowQrHomeAiAssistant } from "@/lib/qr-home-ai-visibility";

export const dynamic = "force-dynamic";

export default async function QrOrderPage() {
  let titleData = emptyQrPublicTitleSettings();
  let showAiAssistant = false;
  try { titleData = await getQrScreenTitleData("order_history"); } catch { titleData.storeName = "탑동김치찌개"; /* Keep a readable fallback if public title settings are unavailable. */ }
  try {
    const [displayEnabled, runtime] = await Promise.all([getQrHistoryAiDisplay(), getAiRuntimeSettings()]);
    showAiAssistant = runtime.customerPaidTestEnabled && runtime.apiReady && runtime.settings.orderEnabled && runtime.settings.tableEnabled ||
      shouldShowQrHomeAiAssistant(
      displayEnabled && runtime.apiReady && runtime.settings.orderEnabled && runtime.settings.tableEnabled,
      runtime.orderAvailable,
      runtime.budgetEnforcementReady,
    );
  } catch { /* Fail closed; AI availability must not affect QR order history. */ }
  if (!titleData.storeName.trim()) titleData.storeName = "탑동김치찌개";
  return <><QrDevTestBadge /><QrOrderHistory titleData={titleData} showAiAssistant={showAiAssistant} /></>;
}
