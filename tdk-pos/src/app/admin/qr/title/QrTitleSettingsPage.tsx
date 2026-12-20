import { redirect } from "next/navigation";
import AdminWorkspaceShell from "../../AdminWorkspaceShell";
import styles from "../../admin.module.css";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { canManageMenu } from "@/lib/permissions";
import { getAdminSidebarPermissions } from "@/lib/admin-sidebar-permissions";
import { getQrHistoryAiDisplay, getQrOrderAiDisplay, getQrPublicTitleData, getQrTitleScreenSettings, listQrTitleScreenPhotos } from "@/lib/qr-title-settings";
import { defaultQrTitleScreenSettings, emptyQrPublicTitleSettings, type QrPublicTitleSettings, type QrTitleScreenId, type QrTitleScreenSettings } from "@/lib/qr-title-model";
import { listPublicQrNotices } from "@/lib/qr-notices";
import { listQrContentItems, listQrContentWebtoonChoices } from "@/lib/qr-content";
import { logQrContentError } from "@/lib/qr-content-errors";
import { getAiRuntimeSettings } from "@/lib/ai-settings";
import type { QrPublicNotice } from "@/lib/qr-notice-model";
import QrTitleManagementClient, { type QrTitleAdminPhoto } from "./QrTitleManagementClient";
import QrContentAreaManager from "./QrContentAreaManager";

export const dynamic = "force-dynamic";

export default async function QrTitleSettingsPage({ screenId }: { screenId: QrTitleScreenId }) {
  const staff = await getCurrentAdminStaff();
  if (!staff) redirect("/tdkadm/login");
  if (!canManageMenu(staff.role)) redirect("/tdkadm");
  const sidebarPermissions = await getAdminSidebarPermissions(staff);

  let loadError = "";
  let previewSettings: QrPublicTitleSettings = emptyQrPublicTitleSettings();
  let orderSettings: QrTitleScreenSettings = defaultQrTitleScreenSettings("order");
  let historySettings: QrTitleScreenSettings = defaultQrTitleScreenSettings("order_history");
  let orderPhotos: QrTitleAdminPhoto[] = [];
  let historyPhotos: QrTitleAdminPhoto[] = [];
  let previewNotices: QrPublicNotice[] = [];
  let aiDisplay = screenId === "order";
  let aiAvailabilityMessage = "AI 서비스 상태를 확인하지 못했습니다. 고객 화면에서 표시 여부를 확인해 주세요.";
  let contentLoadError = "";
  let topItems: Awaited<ReturnType<typeof listQrContentItems>> = [];
  let bottomItems: Awaited<ReturnType<typeof listQrContentItems>> = [];
  let webtoonChoices: Awaited<ReturnType<typeof listQrContentWebtoonChoices>> = [];
  try {
    const publicSettings = await getQrPublicTitleData();
    const [storedOrderPhotos, storedHistoryPhotos, savedOrderSettings, savedHistorySettings] = await Promise.all([
      listQrTitleScreenPhotos("order"), listQrTitleScreenPhotos("order_history"),
      getQrTitleScreenSettings("order", publicSettings.storeName), getQrTitleScreenSettings("order_history", publicSettings.storeName),
    ]);
    const adminPhotos = (screenId: QrTitleScreenId, storedPhotos: Awaited<ReturnType<typeof listQrTitleScreenPhotos>>) => storedPhotos.map(photo => ({
      ...photo,
      previewUrl: `/api/admin/qr-title/photos/${photo.photoId}?kind=preview&asset=${photo.assetId}&screen=${screenId}`,
      sourceUrl: `/api/admin/qr-title/photos/${photo.photoId}?kind=source&asset=${photo.assetId}&screen=${screenId}`,
    }));
    orderPhotos = adminPhotos("order", storedOrderPhotos);
    historyPhotos = adminPhotos("order_history", storedHistoryPhotos);
    orderSettings = savedOrderSettings;
    historySettings = savedHistorySettings;
    previewSettings = publicSettings;
    aiDisplay = screenId === "order_history" ? await getQrHistoryAiDisplay() : await getQrOrderAiDisplay();
  } catch {
    loadError = "타이틀 사진 설정을 불러오지 못했습니다. 사진 기능은 화면에서 다시 시도해 주세요.";
  }

  {
    try {
      const [loadedTopItems, loadedBottomItems, loadedWebtoonChoices] = await Promise.all([
        listQrContentItems(screenId, "top"),
        screenId === "order_history" ? listQrContentItems("order_history", "bottom") : Promise.resolve([]),
        listQrContentWebtoonChoices(),
      ]);
      topItems = loadedTopItems;
      bottomItems = loadedBottomItems;
      webtoonChoices = loadedWebtoonChoices;
    } catch (error) {
      logQrContentError("admin-page-load", error);
      contentLoadError = "안내 콘텐츠를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.";
    }
  }

  if (screenId === "order_history") {
    try { previewNotices = await listPublicQrNotices(); } catch { /* Keep the title preview available if public notices cannot be loaded. */ }
  }

  try {
    const runtime = await getAiRuntimeSettings();
    const reasons: string[] = [];
    if (screenId === "order" && !runtime.settings.orderEnabled) reasons.push("주문 AI 사용 꺼짐");
    if (screenId === "order" && !runtime.settings.tableEnabled) reasons.push("테이블 QR AI 사용 꺼짐");
    if (!runtime.orderAvailable) {
      reasons.push("주문 AI 서비스 미준비");
      if (!runtime.apiReady) reasons.push("API 키 미준비");
      if (!runtime.settings.orderModel) reasons.push("주문 기본 모델 미설정");
    }
    if (!runtime.budgetEnforcementReady) reasons.push("예산 집행 미준비");
    aiAvailabilityMessage = reasons.length
      ? `현재 고객 화면 미표시 (${reasons.join(", ")})`
      : "고객 화면에 표시할 수 있는 AI 서비스 상태입니다.";
  } catch { /* Keep title settings available if AI status cannot be loaded. */ }

  return <AdminWorkspaceShell {...sidebarPermissions} userName={staff.name}>
    <div className={styles.content}>
      <div className={styles.pageHeading}><h1>{screenId === "order_history" ? "QR 홈 설정" : "QR 주문 설정"}</h1></div>
      <div className="space-y-6">
        {loadError && <p role="alert" className="text-red-700">설정을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.</p>}
        {loadError ? <div className="space-y-6">
          <QrContentAreaManager screen={screenId} position="top" initialItems={topItems} initialWebtoons={webtoonChoices} initialError={contentLoadError} />
          {screenId === "order_history" && <QrContentAreaManager screen="order_history" position="bottom" initialItems={bottomItems} initialWebtoons={webtoonChoices} initialError={contentLoadError} />}
        </div> : <QrTitleManagementClient screenId={screenId} screenLabel="타이틀 설정" initialSettings={screenId === "order_history" ? historySettings : orderSettings} initialPhotos={screenId === "order_history" ? historyPhotos : orderPhotos} initialError={loadError} previewNotices={previewNotices} previewSettings={previewSettings} initialAiDisplay={aiDisplay} aiAvailabilityMessage={aiAvailabilityMessage} initialTopItems={topItems} initialBottomItems={bottomItems} initialWebtoons={webtoonChoices} contentLoadError={contentLoadError} />}
      </div>
    </div>
  </AdminWorkspaceShell>;
}
