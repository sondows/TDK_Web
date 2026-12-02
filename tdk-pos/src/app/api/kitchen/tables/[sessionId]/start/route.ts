import { getCurrentKdsStaff } from "@/lib/kds-auth";
import { kdsStartUndoWindowMs, MAX_KDS_COMPLETION_COUNTDOWN_SECONDS } from "@/lib/kds-model";
import { undoKdsTableStart, startKdsTable, KdsActionError } from "@/lib/kds-server";
import { getKdsCompletionCountdownSeconds } from "@/lib/kds-completion-countdown-setting";

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  if (!(await getCurrentKdsStaff())) {
    return Response.json({ success: false, message: "KDS 로그인이 필요합니다." }, { status: 401 });
  }
  const sessionId = Number((await params).sessionId);
  type WaitingSnapshot = { taskId: number; changedAtMs: number | null };
  const body = await request.json().catch(() => null) as { waiting?: unknown; action?: unknown; batchStartId?: unknown; taskIds?: unknown; queuedUndoDelayMs?: unknown; startSource?: unknown } | null;
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0 || !body ||
    !["START", "UNDO", "START_VISIBLE"].includes(String(body.action)) ||
    (body.startSource !== undefined && !["MENU", "STATUS", "TABLE"].includes(String(body.startSource))) ||
    (body.action === "START" && body.taskIds !== undefined &&
      (!Array.isArray(body.taskIds) || body.taskIds.length === 0 || body.taskIds.length > 1000 ||
        !body.taskIds.every(taskId => Number.isSafeInteger(taskId) && Number(taskId) > 0))) ||
    (body.action === "UNDO" && (typeof body.batchStartId !== "string" || body.batchStartId.length > 36 ||
      !Array.isArray(body.taskIds) || body.taskIds.length === 0 || body.taskIds.length > 1000 ||
      !body.taskIds.every(taskId => Number.isSafeInteger(taskId) && Number(taskId) > 0)))) {
    return Response.json({ success: false, message: "테이블 조리 작업 요청을 확인해 주세요." }, { status: 400 });
  }
  const waiting = body.waiting;
  const validWaiting = (value: unknown): value is WaitingSnapshot => {
    if (!value || typeof value !== "object") return false;
    const row = value as Record<string, unknown>;
    return Number.isSafeInteger(row.taskId) && Number(row.taskId) > 0 &&
      (row.changedAtMs === null || (Number.isSafeInteger(row.changedAtMs) && Number(row.changedAtMs) >= 0));
  };
  if (body.action === "START_VISIBLE" && (!Array.isArray(waiting) || !waiting.length || waiting.length > 1000 ||
    !waiting.every(validWaiting) || new Set(waiting.map(task => task.taskId)).size !== waiting.length)) {
    return Response.json({ success: false, message: "대기 중인 테이블 작업 목록을 확인해 주세요." }, { status: 400 });
  }
  if (body.queuedUndoDelayMs !== undefined && (!Number.isInteger(body.queuedUndoDelayMs) ||
    (body.queuedUndoDelayMs as number) < 0 || (body.queuedUndoDelayMs as number) > MAX_KDS_COMPLETION_COUNTDOWN_SECONDS * 1000)) {
    return Response.json({ success: false, message: "조리 시작 취소 시각을 확인할 수 없습니다." }, { status: 400 });
  }
  try {
    const dbStartedAt = performance.now();
    const startUndoWindow = kdsStartUndoWindowMs(await getKdsCompletionCountdownSeconds());
    const result = body.action === "UNDO"
      ? await undoKdsTableStart(sessionId, body.batchStartId as string, body.taskIds as number[],
          body.queuedUndoDelayMs as number | undefined, startUndoWindow)
      : body.action === "START_VISIBLE" ? await startKdsTable(sessionId, undefined, startUndoWindow, "TABLE", waiting as WaitingSnapshot[])
      : await startKdsTable(sessionId, body.taskIds as number[] | undefined, startUndoWindow,
          body.startSource === "MENU" || body.startSource === "STATUS" ? body.startSource : "TABLE");
    return Response.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store",
      "Server-Timing": `kds-db;dur=${(performance.now() - dbStartedAt).toFixed(1)}` } });
  } catch (error) {
    if (error instanceof KdsActionError) {
      return Response.json({ success: false, message: error.message }, { status: error.statusCode });
    }
    console.error("KDS 테이블 일괄 시작 오류:", error);
    return Response.json({ success: false, message: "테이블 조리 작업을 시작하지 못했습니다." }, { status: 500 });
  }
}
