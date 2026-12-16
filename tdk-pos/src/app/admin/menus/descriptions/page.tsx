import { redirect } from "next/navigation";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { getAdminSidebarPermissions } from "@/lib/admin-sidebar-permissions";
import AdminWorkspaceShell from "../../AdminWorkspaceShell";
import { MenuDescriptionContent } from "./MenuDescriptionContent";

export const dynamic = "force-dynamic";
export default async function MenuDescriptionsPage() {
  const staff=await getCurrentAdminStaff(); if (!staff) redirect("/tdkadm/login");
  const sidebarPermissions=await getAdminSidebarPermissions(staff);
  return <AdminWorkspaceShell {...sidebarPermissions} userName={staff.name}><MenuDescriptionContent integrated /></AdminWorkspaceShell>;
}
