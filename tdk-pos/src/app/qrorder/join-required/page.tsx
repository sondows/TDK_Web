import QrDevTestBadge from "../QrDevTestBadge";
import QrJoinRequiredContent from "../QrJoinRequiredContent";

export const dynamic = "force-dynamic";

export default function QrOrderJoinRequiredPage() {
  return <main className="mx-auto min-h-svh max-w-lg bg-slate-50 px-6 text-center text-slate-900">
    <QrDevTestBadge />
    <QrJoinRequiredContent />
  </main>;
}
