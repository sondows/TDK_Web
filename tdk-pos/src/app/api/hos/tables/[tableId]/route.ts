import { db } from "@/db";
import { getCurrentHosStaff } from "@/lib/hos-auth";
import { readHosTableDetail } from "@/lib/hos-table-detail";

export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ tableId: string }> }) {
  if (!await getCurrentHosStaff()) return Response.json({ success: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    const tableId = Number((await params).tableId);
    if (!Number.isSafeInteger(tableId) || tableId <= 0) return Response.json({ success: false }, { status: 400 });
    return await db.transaction(tx => readHosTableDetail(tx, tableId), { isolationLevel: "repeatable read", accessMode: "read only" });
  } catch (error) {
    console.error("HOS table details unavailable", { code: (error as { code?: string }).code });
    return Response.json({ success: false, message: "주문 내역을 불러오지 못했습니다." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}