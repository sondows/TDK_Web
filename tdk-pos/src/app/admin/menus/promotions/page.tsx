import { redirect } from "next/navigation";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { canManageMenu } from "@/lib/permissions";
import { getAdminSidebarPermissions } from "@/lib/admin-sidebar-permissions";
import { listPromotionMenus, listPromotions } from "@/lib/promotion-admin";
import AdminWorkspaceShell from "../../AdminWorkspaceShell";
import PromotionsClient from "./PromotionsClient";

export const dynamic = "force-dynamic";
export default async function PromotionsPage() {
  const staff = await getCurrentAdminStaff();
  if (!staff) redirect("/tdkadm/login");
  if (!canManageMenu(staff.role)) redirect("/tdkadm");
  const [sidebarPermissions, promotions, menus] = await Promise.all([
    getAdminSidebarPermissions(staff), listPromotions(), listPromotionMenus(),
  ]);
  return <AdminWorkspaceShell {...sidebarPermissions} userName={staff.name}>
    <PromotionsClient initialPromotions={promotions} menus={menus} />
  </AdminWorkspaceShell>;
}
