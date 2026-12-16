import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { tableSessionMerges } from "@/db/schema";
import { getHosFullCancellationActor } from "@/lib/hos-full-cancellation-auth";
import { readHosTableDetail } from "@/lib/hos-table-detail";
import { lockOrderVisits } from "@/lib/order-visit-lock";
import { executeLockedBatchOrderCancellation } from "@/lib/order-cancellation-service";

type DetailItem = { orderItemId: number; parentOrderItemId: number | null; effectiveQty: number };
type DetailOrder = { status: string; items: DetailItem[] };

export async function POST(request: Request, { params }: { params: Promise<{ tableId: string }> }) {
  const actor = await getHosFullCancellationActor();
  if (!actor) return Response.json({ success: false, message: "로그인이 필요합니다." }, { status: 401 });
  try {
    const tableId = Number((await params).tableId);
    const body = await request.json().catch(() => null) as { sessionId?: unknown; orderSnapshot?: unknown } | null;
    const sessionId = body?.sessionId;
    if (!Number.isSafeInteger(tableId) || tableId <= 0 || typeof sessionId !== "number" || !Number.isSafeInteger(sessionId) || sessionId <= 0 ||
      typeof body?.orderSnapshot !== "string" || !/^[0-9a-f]{64}$/.test(body.orderSnapshot)) {
      return Response.json({ success: false, message: "테이블과 주문 확인 정보를 확인해 주세요." }, { status: 400 });
    }
    const snapshot = body.orderSnapshot;
    const result = await db.transaction(async tx => {
      await lockOrderVisits(tx, { tableIds: [tableId] });
      const response = await readHosTableDetail(tx, tableId);
      const detail = await response.json() as { session?: { sessionId: number } | null; orderSnapshot?: string; orders?: DetailOrder[] };
      if (!response.ok || !detail.session || detail.session.sessionId !== sessionId) throw new Error("테이블 이용 정보가 변경되었습니다. 다시 확인해 주세요.");
      const [source] = await tx.select({ id: tableSessionMerges.mergeId }).from(tableSessionMerges)
        .where(and(eq(tableSessionMerges.sourceSessionId, sessionId), eq(tableSessionMerges.status, "ACTIVE"))).limit(1);
      if (source) throw new Error("합석 대상 테이블의 주문을 확인해 주세요.");
      if (snapshot !== detail.orderSnapshot) throw new Error("주문내역이 변경되었습니다. 다시 확인해 주세요.");
      const orders = detail.orders ?? [];
      if (orders.some(order => !["OPEN", "ACCEPTED", "CANCELLED"].includes(order.status) && order.items.some(item => item.effectiveQty > 0))) {
        throw new Error("취소할 수 없는 주문이 포함되어 있습니다.");
      }
      const active = orders.filter(order => ["OPEN", "ACCEPTED"].includes(order.status)).flatMap(order => order.items).filter(item => item.effectiveQty > 0);
      const ids = new Set(active.map(item => item.orderItemId));
      const normalized = active.filter(item => item.parentOrderItemId === null || !ids.has(item.parentOrderItemId))
        .map(item => ({ orderItemId: item.orderItemId, qty: item.effectiveQty }));
      if (!normalized.length) throw new Error("취소할 주문이 없습니다.");
      return executeLockedBatchOrderCancellation(tx, { normalized, componentUpdates: [], allIds: normalized.map(item => item.orderItemId),
        currentSessionId: sessionId, reason: "기타", detail: "HOS 전체 주문취소", authorize: async () => actor.staffId });
    }, { isolationLevel: "read committed" });
    return Response.json({ success: true, fullOrderCancellation: result.isFullOrderCancellation }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ success: false, message: error instanceof Error ? error.message : "주문 취소에 실패했습니다." }, { status: 409 });
  }
}
