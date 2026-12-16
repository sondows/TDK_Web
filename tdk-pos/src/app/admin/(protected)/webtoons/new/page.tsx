import { redirect } from "next/navigation";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { canManageMenu } from "@/lib/permissions";
import WebtoonNewEditor from "../WebtoonNewEditor";

export default async function NewWebtoonPage() {
  const staff = await getCurrentAdminStaff();
  if (!staff || !canManageMenu(staff.role)) redirect("/tdkadm");
  return <WebtoonNewEditor />;
}
