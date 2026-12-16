import WebtoonAdminList from "./WebtoonAdminList"; // The list is the entry point for webtoon management.
import { redirect } from "next/navigation";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { canManageMenu } from "@/lib/permissions";
import { getWebtoonDisplaySettings, listAdminWebtoons } from "@/lib/webtoons";
export const dynamic = "force-dynamic";
export default async function WebtoonAdminPage() {
  const staff = await getCurrentAdminStaff();
  if (!staff || !canManageMenu(staff.role)) redirect("/tdkadm");
  const result = await Promise.all([listAdminWebtoons(), getWebtoonDisplaySettings()]).then(([items, settings]) => ({ items, settings, error: "" }))
    .catch(() => ({ items: [], settings: null, error: "목록을 불러오지 못했습니다. 새로고침해 주세요." }));
  return <WebtoonAdminList initialItems={result.items} initialSettings={result.settings} initialError={result.error} />;
}
