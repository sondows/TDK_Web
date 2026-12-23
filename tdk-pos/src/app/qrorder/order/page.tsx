import QrMenuClient from "@/app/qr/QrMenuClient";
import { emptyQrPublicTitleSettings } from "@/lib/qr-title-model";
import { getQrOrderAiDisplay, getQrScreenTitleData } from "@/lib/qr-title-settings";
import { getAiRuntimeSettings } from "@/lib/ai-settings";
import { shouldShowQrCustomerAiAssistant } from "@/lib/qr-home-ai-visibility";
import QrDevTestBadge from "../QrDevTestBadge";
import { cookies } from "next/headers";
import { getQrAccessTokenFromCookies, QR_DEV_TEST_COOKIE, resolveQrDevTestSession, resolveQrOrderSession } from "@/lib/qr-order-auth";
import { getQrOrderingStatus } from "@/lib/qr-ordering";
import { DEFAULT_QR_AUTH_GUIDE } from "@/lib/qr-auth-guide-model";
import { getQrAuthGuide } from "@/lib/qr-auth-guide-settings";

export const dynamic = "force-dynamic";

export default async function QrOrderMenuPage() {
  let initialTitleData = emptyQrPublicTitleSettings();
  try { initialTitleData = await getQrScreenTitleData("order"); } catch { initialTitleData.storeName = "탑동김치찌개"; /* Keep a readable fallback if public title settings are unavailable. */ }
  if (!initialTitleData.storeName.trim()) initialTitleData.storeName = "탑동김치찌개";
  const customerPromise = resolveQrDevTestSession((await cookies()).get(QR_DEV_TEST_COOKIE)?.value)
    .then(async customer => customer ?? await resolveQrOrderSession(await getQrAccessTokenFromCookies()));
  const [orderingStatus, customer, qrAuthGuide, orderAiDisplay, aiRuntime] = await Promise.all([
    getQrOrderingStatus(),
    customerPromise.catch(() => null),
    getQrAuthGuide().catch(() => DEFAULT_QR_AUTH_GUIDE),
    getQrOrderAiDisplay().catch(() => false),
    getAiRuntimeSettings().catch(() => null),
  ]);
  const showMenuOrderAiAssistant = Boolean(aiRuntime?.apiReady && (aiRuntime.customerPaidTestEnabled && aiRuntime.settings.orderEnabled &&
    aiRuntime.settings.tableEnabled && Boolean(aiRuntime.settings.orderModel) || shouldShowQrCustomerAiAssistant(
    orderAiDisplay,
    aiRuntime.settings.orderEnabled,
    aiRuntime.settings.tableEnabled,
    aiRuntime.orderAvailable,
    aiRuntime.budgetEnforcementReady,
  )));
  return <><QrDevTestBadge /><QrMenuClient key={customer?.tableId ?? "no-table"} tableOrderMode
    initialOrderingStatus={orderingStatus} qrAuthGuide={qrAuthGuide}
    cartTableId={customer?.tableId ?? null} initialTitleData={initialTitleData} showMenuOrderAiAssistant={showMenuOrderAiAssistant} /></>;
}
