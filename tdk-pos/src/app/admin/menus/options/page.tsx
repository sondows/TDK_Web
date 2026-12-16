import { redirect } from "next/navigation";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { getAdminSidebarPermissions } from "@/lib/admin-sidebar-permissions";
import { canManageMenu } from "@/lib/permissions";
import { listCommonOptions } from "@/lib/common-option-management";
import AdminWorkspaceShell from "../../AdminWorkspaceShell";
import styles from "../../admin.module.css";
import CommonOptionManager from "./CommonOptionManager";

export const dynamic = "force-dynamic";
export default async function CommonOptionsPage() {
  const staff = await getCurrentAdminStaff();
  if (!staff) redirect("/tdkadm/login");
  if (!canManageMenu(staff.role)) redirect("/tdkadm");
  const permissions = await getAdminSidebarPermissions(staff);
  const options = await listCommonOptions();
  return <AdminWorkspaceShell {...permissions} userName={staff.name}><div className={styles.content}>
    <div className={styles.pageHeading}><h1>옵션 관리</h1><p className={styles.pageDescription}>여러 메뉴에서 사용하는 옵션과 외국어 번역을 관리합니다.</p></div>
    <CommonOptionManager initialOptions={options} />
  </div></AdminWorkspaceShell>;
}
