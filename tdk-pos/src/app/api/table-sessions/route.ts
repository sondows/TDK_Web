import { db } from "@/db";
import { diningTables, tableSessionMerges, tableSessions } from "@/db/schema";
import { getCurrentStaff } from "@/lib/auth";
import { getCurrentHosStaff } from "@/lib/hos-auth";
import { getPosLoginMode } from "@/lib/pos-login-mode";
import { and, eq, inArray } from "drizzle-orm";
import { DailyOpeningRequiredError, ensureDailyOpeningCash } from "@/lib/daily-opening-cash";

export async function POST(request: Request) {
  try {
    const posStaff = await getCurrentStaff();
    const hosStaff = posStaff ? null : await getCurrentHosStaff();
    const currentStaff = posStaff ?? hosStaff;
    const sharedMode = await getPosLoginMode() === "SHARED";

    if (!currentStaff && !sharedMode) {
      return Response.json(
        { success: false, message: "로그인이 필요합니다." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const tableId = Number(body.tableId);
    const personCount = Number(body.personCount ?? 0);
    const babyCount = Number(body.babyCount ?? 0);

    if (!Number.isInteger(tableId) || tableId <= 0) {
      return Response.json(
        { success: false, message: "유효한 테이블 번호가 필요합니다." },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(personCount) ||
      !Number.isInteger(babyCount) ||
      personCount < 0 ||
      babyCount < 0
    ) {
      return Response.json(
        { success: false, message: "인원 수는 0 이상의 정수여야 합니다." },
        { status: 400 }
      );
    }

    const openSessions = await db
      .select({ sessionId: tableSessions.sessionId })
      .from(tableSessions)
      .where(
        and(
          eq(tableSessions.tableId, tableId),
          eq(tableSessions.status, "OPEN")
        )
      )
      ;

    const activeMergedSources = openSessions.length
      ? await db.select({ sourceSessionId: tableSessionMerges.sourceSessionId })
        .from(tableSessionMerges)
        .where(and(eq(tableSessionMerges.status, "ACTIVE"), inArray(tableSessionMerges.sourceSessionId, openSessions.map(session => session.sessionId))))
      : [];
    const mergedSourceIds = new Set(activeMergedSources.map(merge => merge.sourceSessionId));
    const openSession = openSessions.find(session => !mergedSourceIds.has(session.sessionId));

    if (openSession) {
      return Response.json(
        { success: false, message: "이미 사용 중인 테이블입니다." },
        { status: 409 }
      );
    }

    const sessionId = await db.transaction(async tx => {
      if (!hosStaff) await ensureDailyOpeningCash(tx);
      const [table] = await tx.select({ tableId: diningTables.tableId }).from(diningTables)
        .where(and(eq(diningTables.tableId, tableId), eq(diningTables.isActive, 1))).for("update").limit(1);
      if (!table) throw new Error("테이블을 찾을 수 없습니다.");
      const openRows = await tx.select({ sessionId: tableSessions.sessionId }).from(tableSessions)
        .where(and(eq(tableSessions.tableId, tableId), eq(tableSessions.status, "OPEN")));
      const activeMerges = openRows.length ? await tx.select({ sourceSessionId: tableSessionMerges.sourceSessionId })
        .from(tableSessionMerges).where(and(eq(tableSessionMerges.status, "ACTIVE"), inArray(tableSessionMerges.sourceSessionId, openRows.map(row => row.sessionId)))) : [];
      const mergedSourceIds = new Set(activeMerges.map(merge => Number(merge.sourceSessionId)));
      if (openRows.some(row => !mergedSourceIds.has(Number(row.sessionId)))) throw new Error("이미 사용 중인 테이블입니다.");
      const [insertResult] = await tx.insert(tableSessions).values({
        tableId, personCount, babyCount, status: "OPEN",
        peopleCountSource: body.personCount != null || body.babyCount != null ? "STAFF" : "UNSET",
        openedByStaffId: currentStaff?.staffId,
      });
      return Number(insertResult.insertId);
    });

    return Response.json({
      success: true,
      message: "테이블 사용을 시작했습니다.",
      sessionId,
    });
  } catch (error) {
    if (error instanceof DailyOpeningRequiredError) return Response.json({ success: false, openingRequired: true, message: error.message }, { status: 428 });
    if (error instanceof Error && error.message === "이미 사용 중인 테이블입니다.") return Response.json({ success: false, message: error.message }, { status: 409 });
    console.error("테이블 세션 생성 오류:", error);

    return Response.json(
      { success: false, message: "테이블 세션 생성에 실패했습니다." },
      { status: 500 }
    );
  }
}
