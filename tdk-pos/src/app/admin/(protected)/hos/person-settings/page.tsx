import { redirect } from "next/navigation";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import HosPersonSettingsForm from "./HosPersonSettingsForm";

export default async function HosPersonSettingsPage() {
  const member = await getCurrentAdminStaff();
  if (!member) redirect("/tdkadm/login");
  if (member.role !== "OWNER") redirect("/tdkadm");
  return <main className="p-4">
    <div className="mb-5">
      <h1 className="text-2xl font-bold">인원설정</h1>
      <p className="mt-1 text-sm text-slate-600">HOS 인원 수정창에 표시할 명칭과 연령 안내를 설정합니다.</p>
    </div>
    <HosPersonSettingsForm />
  </main>;
}
