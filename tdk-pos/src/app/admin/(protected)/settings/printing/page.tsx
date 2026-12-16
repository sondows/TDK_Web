import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentAdminStaff } from "@/lib/admin-auth";
import { getReceiptAutoPrintAfterPayment } from "@/lib/receipt-auto-print-setting";
import ReceiptAutoPrintSettingsForm from "@/app/pos/admin/settings/ReceiptAutoPrintSettingsForm";
import QrLabelPrintSettingsForm from "./QrLabelPrintSettings";
import styles from "../../../admin.module.css";

export default async function AdminPrintingSettingsPage() {
  if (!await getCurrentAdminStaff()) redirect("/tdkadm/login");
  const receiptAutoPrint = await getReceiptAutoPrintAfterPayment();

  return <div className={styles.content}>
    <div className="max-w-xl">
      <div className={styles.pageHeading}>
        <div className="flex items-center gap-3">
          <Link aria-label="관리센터로 돌아가기" className="text-2xl font-semibold text-slate-700 hover:text-slate-900" href="/tdkadm">←</Link>
          <h1>인쇄 설정</h1>
        </div>
      </div>
      <ReceiptAutoPrintSettingsForm initialEnabled={receiptAutoPrint} />
      <QrLabelPrintSettingsForm />
    </div>
  </div>;
}
