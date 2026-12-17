import { redirect } from "next/navigation";
import AdminWorkspaceShell from "../../AdminWorkspaceShell";
import styles from "../../admin.module.css";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { getAdminSidebarPermissions } from "@/lib/admin-sidebar-permissions";
import { canManageMenu } from "@/lib/permissions";
import { getQrOrderSettings } from "@/lib/qr-order-settings";
import QrOrderSettingsEditor from "./QrOrderSettingsEditor";

export const dynamic = "force-dynamic";

export default async function QrOrderSettingsPage() {
  const staff = await getCurrentAdminStaff();
  if (!staff) redirect("/tdkadm/login");
  if (!canManageMenu(staff.role)) redirect("/tdkadm");
  const [sidebar, settings] = await Promise.all([
    getAdminSidebarPermissions(staff),
    getQrOrderSettings().catch(() => null),
  ]);
  return <AdminWorkspaceShell {...sidebar} userName={staff.name}>
    <div className={styles.content}>
      <div className={styles.pageHeading}><h1>QR 주문 운영 설정</h1><p className={styles.pageDescription}>QR 주문 운영 시간과 주문인증 사용 여부를 설정합니다.</p></div>
      {settings ? <QrOrderSettingsEditor initialSettings={settings} /> : <p role="alert">QR 주문 운영 설정을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>}
    </div>
  </AdminWorkspaceShell>;
}
