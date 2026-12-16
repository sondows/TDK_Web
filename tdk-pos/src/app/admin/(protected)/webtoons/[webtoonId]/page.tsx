import WebtoonAdminDetail from "../WebtoonAdminDetail";
import { redirect } from "next/navigation";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { canManageMenu } from "@/lib/permissions";
import { getAdminWebtoon } from "@/lib/webtoons";
import { notFound } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function WebtoonAdminDetailPage({ params }: { params: Promise<{ webtoonId: string }> }) {
  const staff = await getCurrentAdminStaff(); if (!staff || !canManageMenu(staff.role)) redirect("/tdkadm");
  const { webtoonId } = await params;
  if (!/^[1-9]\d{0,14}$/.test(webtoonId)) notFound();
  const initialWebtoon = await getAdminWebtoon(Number(webtoonId));
  if (!initialWebtoon) notFound();
  return <WebtoonAdminDetail webtoonId={webtoonId} initialWebtoon={initialWebtoon} />;
}
