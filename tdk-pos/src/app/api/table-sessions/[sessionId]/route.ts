import { and, eq, inArray, isNull, or } from "drizzle-orm";

import { db } from "@/db";
import { lockOrderVisits, OrderVisitScopeChanged } from "@/lib/order-visit-lock";
import { qrOrders, qrSessionInvites, qrSessions, tableSessionMerges, tableSessions } from "@/db/schema";
import { getCurrentStaff } from "@/lib/auth";
import { getCurrentHosStaff } from "@/lib/hos-auth";
import { getPosLoginMode } from "@/lib/pos-login-mode";
import { cancelOrphanedUnpaidCheckouts } from "@/lib/orphan-checkout-cancellation";
import { finishQrOrderAuthorizationForClosedVisits } from "@/lib/qr-table-order-claims";
import { readVisitSettlement } from "@/lib/visit-coupon-store";

export async function PATCH(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const currentStaff = await getCurrentStaff();
  if (!currentStaff) return Response.json({ success: false, message: "로그인이 필요합니다." }, { status: 401 });

  const sessionId = Number((await params).sessionId);
  if (!Number.isInteger(sessionId) || sessionId <= 0) return Response.json({ success: false, message: "유효한 테이블 세션 번호가 필요합니다." }, { status: 400 });

  try {
    const [tableSession] = await db.select({ status: tableSessions.status, sessionKind: tableSessions.sessionKind, tableId: tableSessions.tableId }).from(tableSessions).where(eq(tableSessions.sessionId, sessionId)).limit(1);
    if (!tableSession) return Response.json({ success: false, message: "테이블 세션을 찾을 수 없습니다." }, { status: 404 });
    if (tableSession.sessionKind !== "DINE_IN") return Response.json({ success: false, message: "포장 주문은 최종 결제완료로 종료해 주세요." }, { status: 409 });
    if (tableSession.status !== "OPEN") return Response.json({ success: false, message: "이미 종료되었거나 취소된 테이블입니다." }, { status: 409 });
    const closed = await db.transaction(async tx => {
      await lockOrderVisits(tx, { sessionIds: [sessionId] });
      const [lockedSession] = await tx.select({ status: tableSessions.status, sessionKind: tableSessions.sessionKind,
        tableId: tableSessions.tableId }).from(tableSessions).where(eq(tableSessions.sessionId, sessionId)).limit(1);
      if (!lockedSession || lockedSession.status !== "OPEN" || lockedSession.sessionKind !== "DINE_IN" ||
        lockedSession.tableId !== tableSession.tableId) return { kind: "CONFLICT" as const };
      if ((await readVisitSettlement(tx, new Map([[sessionId, 0]]))).coupon.face > 0)
        return { kind: "COUPON" as const };
      const customerSessionScope = lockedSession.tableId === null
        ? eq(qrSessions.sessionId, sessionId)
        : or(eq(qrSessions.sessionId, sessionId), and(isNull(qrSessions.sessionId),
          eq(qrSessions.tableId, lockedSession.tableId), eq(qrSessions.status, "ACTIVE")))!;
      const relatedQrSessions = await tx.select({ qrSessionId: qrSessions.qrSessionId })
        .from(qrSessions).where(customerSessionScope).for("update");
      const qrSessionIds = relatedQrSessions.map(row => Number(row.qrSessionId));
      if (qrSessionIds.length) {
        const pendingQrOrders = await tx.select({ qrOrderId: qrOrders.qrOrderId }).from(qrOrders)
          .where(and(eq(qrOrders.status, "PENDING"), inArray(qrOrders.qrSessionId, qrSessionIds)));
        if (pendingQrOrders.length) return { kind: "PENDING_QR" as const, count: pendingQrOrders.length };
      }
      const [updateResult] = await tx.update(tableSessions).set({ status: "CLOSED", closedAt: new Date(), closedByStaffId: currentStaff.staffId }).where(and(eq(tableSessions.sessionId, sessionId), eq(tableSessions.status, "OPEN"), eq(tableSessions.sessionKind, "DINE_IN")));
      if (updateResult.affectedRows !== 1) return { kind: "CONFLICT" as const };
      await finishQrOrderAuthorizationForClosedVisits(tx, [sessionId], lockedSession.tableId === null ? [] : [Number(lockedSession.tableId)], qrSessionIds);
      const closedAt = new Date();
      await tx.update(qrSessions).set({ status: "CLOSED", closedAt }).where(and(customerSessionScope, eq(qrSessions.status, "ACTIVE")));
      await tx.update(qrSessionInvites).set({ revokedAt: closedAt }).where(and(eq(qrSessionInvites.sessionId, sessionId), isNull(qrSessionInvites.revokedAt)));
      await cancelOrphanedUnpaidCheckouts(tx, [sessionId]);
      await tx.update(tableSessionMerges).set({ status: "SEPARATED", separatedAt: new Date() }).where(and(
        eq(tableSessionMerges.status, "ACTIVE"),
        or(eq(tableSessionMerges.sourceSessionId, sessionId), eq(tableSessionMerges.destinationSessionId, sessionId)),
      ));
      return { kind: "CLOSED" as const };
    }, { isolationLevel: "read committed" });
    if (closed.kind === "PENDING_QR") return Response.json({ success: false,
      message: `미처리 QR 주문 ${closed.count}건을 먼저 승인하거나 거절한 뒤 테이블을 종료해 주세요.` }, { status: 409 });
    if (closed.kind === "COUPON") return Response.json({ success: false,
      message: "선불쿠폰이 등록된 회차는 계산 화면에서 결제완료로 종료해 주세요." }, { status: 409 });
    if (closed.kind !== "CLOSED") return Response.json({ success: false, message: "이미 종료되었거나 취소된 테이블입니다." }, { status: 409 });
    return Response.json({ success: true, message: "테이블 사용을 종료했습니다." });
  } catch (error) {
    if (error instanceof OrderVisitScopeChanged) return Response.json({ success: false, message: error.message }, { status: 409 });
    return Response.json({ success: false, message: "테이블 종료 처리에 실패했습니다." }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const currentStaff = await getCurrentStaff();
  const hosStaff = currentStaff ? null : await getCurrentHosStaff();
  const sharedMode = await getPosLoginMode() === "SHARED";
  if (!currentStaff && !hosStaff && !sharedMode) return Response.json({ success: false, message: "로그인이 필요합니다." }, { status: 401 });
  const sessionId = Number((await params).sessionId);
  if (!Number.isInteger(sessionId) || sessionId <= 0) return Response.json({ success: false, message: "유효한 세션이 필요합니다." }, { status: 400 });
  try {
    const body = await request.json() as { personCount?: unknown; babyCount?: unknown };
    const personCount = Number(body.personCount);
    const babyCount = Number(body.babyCount);
    if (!Number.isInteger(personCount) || !Number.isInteger(babyCount) || personCount < 0 || personCount > 99 || babyCount < 0 || babyCount > 99) {
      return Response.json({ success: false, message: "성인과 아동 인원은 0~99명의 정수로 입력해 주세요." }, { status: 400 });
    }

    const updated = await db.update(tableSessions).set({ personCount, babyCount, peopleCountSource: "STAFF" }).where(and(eq(tableSessions.sessionId, sessionId), eq(tableSessions.status, "OPEN")));
    if (updated[0].affectedRows !== 1) return Response.json({ success: false, message: "사용 중인 테이블 세션을 찾을 수 없습니다." }, { status: 404 });
    return Response.json({ success: true, personCount, babyCount });
  } catch {
    return Response.json({ success: false, message: "인원 정보를 저장할 수 없습니다." }, { status: 500 });
  }
}
