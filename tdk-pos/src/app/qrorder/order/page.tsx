import QrMenuClient from "@/app/qr/QrMenuClient";
import { emptyQrPublicTitleSettings } from "@/lib/qr-title-model";
import { getQrScreenTitleData } from "@/lib/qr-title-settings";
import { listPublicQrNotices } from "@/lib/qr-notices";
import type { QrPublicNotice } from "@/lib/qr-notice-model";
import QrDevTestBadge from "../QrDevTestBadge";
import { cookies, headers } from "next/headers";
import { getQrAccessTokenFromCookies, QR_DEV_TEST_COOKIE, resolveQrDevTestSession, resolveQrOrderSession } from "@/lib/qr-order-auth";
import { getQrOrderingStatus } from "@/lib/qr-ordering";
import { DEFAULT_QR_AUTH_GUIDE } from "@/lib/qr-auth-guide-model";
import { getQrAuthGuide } from "@/lib/qr-auth-guide-settings";
import { hasVerifiedLocalDevelopmentIngress } from "@/lib/host-access";

export const dynamic = "force-dynamic";

export default async function QrOrderMenuPage() {
  let initialTitleData = emptyQrPublicTitleSettings();
  let notices: QrPublicNotice[] = [];
  try { initialTitleData = await getQrScreenTitleData("order"); } catch { initialTitleData.storeName = "탑동김치찌개"; /* Keep a readable fallback if public title settings are unavailable. */ }
  try { notices = await listPublicQrNotices(); } catch { /* Preserve menu ordering if public notices are unavailable. */ }
  if (!initialTitleData.storeName.trim()) initialTitleData.storeName = "탑동김치찌개";
  const customerPromise = resolveQrDevTestSession((await cookies()).get(QR_DEV_TEST_COOKIE)?.value)
    .then(async customer => customer ?? await resolveQrOrderSession(await getQrAccessTokenFromCookies()));
  const [orderingStatus, customer, qrAuthGuide] = await Promise.all([
    getQrOrderingStatus(),
    customerPromise.catch(() => null),
    getQrAuthGuide().catch(() => DEFAULT_QR_AUTH_GUIDE),
  ]);
  const promotionPreviewEnabled = process.env.NODE_ENV === "development" && process.env.DB_NAME === "TDK_POS_TEST" &&
    hasVerifiedLocalDevelopmentIngress(await headers());
  return <><QrDevTestBadge /><QrMenuClient key={customer?.tableId ?? "no-table"} tableOrderMode
    initialOrderingStatus={orderingStatus} qrAuthGuide={qrAuthGuide} promotionPreviewEnabled={promotionPreviewEnabled}
    cartTableId={customer?.tableId ?? null} initialTitleData={initialTitleData} notices={notices} /></>;
}
