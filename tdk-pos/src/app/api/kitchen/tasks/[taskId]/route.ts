import { randomUUID } from "node:crypto";
import { getCurrentKdsStaff } from "@/lib/kds-auth";
import { isKdsPostCookTimerMinutes, kdsStartUndoWindowMs, MAX_KDS_COMPLETION_COUNTDOWN_SECONDS } from "@/lib/kds-model";
import { cancelKdsTaskCompletion, completeWaitingKdsTask, finalizeKdsTaskCompletion, KdsActionError, requestKdsTaskCompletion, saveKdsBoilTime, updateKdsTask } from "@/lib/kds-server";
import { getKdsCookingSettings } from "@/lib/kds-cooking-settings";
import { getKdsCompletionCountdownSeconds } from "@/lib/kds-completion-countdown-setting";

// Never log the error object: mysql errors can include SQL and bound customer data.
function logUnexpectedKdsError(error: unknown, taskId: number, action: unknown, startedAt: number) {
  try {
    const details = error && typeof error === "object" ? error as Record<string, unknown> : {};
    const redact = (value: string) => {
      let text = value;
      for (const [key, secret] of Object.entries(process.env)) {
        if (secret && /PASSWORD|SECRET|TOKEN|DB_HOST|DB_USER|DB_NAME|USERPROFILE/.test(key)) text = text.split(secret).join("[redacted]");
      }
      return text.replace(/(['"`])(?:\\.|(?!\1)[\s\S])*?\1/g, "[redacted]")
        .replace(/(?:https?|mysql):\/\/\S+/gi, "[redacted-url]")
        .replace(/\b(?:password|pin|cookie|authorization|token|session|email|phone)\s*[:=]\s*\S+/gi, "[redacted-field]")
        .replace(/\b[\w.+-]+@[\w.-]+\b/g, "[redacted-email]")
        .replace(/\b\d{3}[- ]?\d{3,4}[- ]?\d{4}\b/g, "[redacted-phone]")
        .replace(/\b(?:SELECT|INSERT INTO|UPDATE|DELETE FROM)\b[\s\S]*/gi, "[redacted-sql]")
        .slice(0, 6000);
    };
    const message = error instanceof Error ? redact(error.message) : "Non-Error exception";
    const frames = error instanceof Error ? error.stack?.split("\n").filter(line => /^\s+at /.test(line)).join("\n") : undefined;
    console.error("[KDS_HTTP500]", {
      requestId: randomUUID(), time: new Date().toISOString(),
      elapsedMs: Math.round((performance.now() - startedAt) * 10) / 10,
      path: `/api/kitchen/tasks/${taskId}`, method: "POST", action, taskId,
      errorName: error instanceof Error ? redact(error.name) : typeof error,
      errorCode: typeof details.code === "string" && /^[A-Z0-9_]+$/.test(details.code) ? details.code : null,
      errorMessage: message, stack: frames ? redact(frames) : null,
    });
  } catch {
    // Diagnostic failures must not change the existing API response.
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const requestStartedAt = performance.now();
  if (!(await getCurrentKdsStaff())) {
    return Response.json({ success: false, message: "KDS 로그인이 필요합니다." }, { status: 401 });
  }
  const taskId = Number((await params).taskId);
  const body = await request.json().catch(() => null) as { action?: unknown; expectedStatus?: unknown; expectedChangedAtMs?: unknown; postCookTimerMinutes?: unknown; boilTasks?: unknown; potStatusCompletion?: unknown; tableMenu?: unknown; completionInputButton?: unknown; expectedRequestAtMs?: unknown; immediate?: unknown; queuedUndoDelayMs?: unknown } | null;
  const actions = ["MENU", "STATUS", "TIME", "ACK", "REQUEST_COMPLETION", "CANCEL_COMPLETION", "FINALIZE_COMPLETION", "SIMPLE_COMPLETE", "ADDON_COMPLETE", "SET_BOIL_TIME"];
  if (!Number.isSafeInteger(taskId) || taskId <= 0 || !body || !actions.includes(String(body.action)) ||
    !["WAITING", "COOKING", "DONE"].includes(String(body.expectedStatus)) ||
    !(body.expectedChangedAtMs === null || (typeof body.expectedChangedAtMs === "number" && Number.isSafeInteger(body.expectedChangedAtMs) && body.expectedChangedAtMs >= 0))) {
    return Response.json({ success: false, message: "조리 작업과 조작을 확인해 주세요." }, { status: 400 });
  }
  if (body.postCookTimerMinutes !== undefined && !isKdsPostCookTimerMinutes(body.postCookTimerMinutes)) return Response.json({ success: false, message: "외부 끓임 시간은 1~60분 범위에서 선택해 주세요." }, { status: 400 });
  if (body.queuedUndoDelayMs !== undefined && (!Number.isInteger(body.queuedUndoDelayMs) ||
    (body.queuedUndoDelayMs as number) < 0 || (body.queuedUndoDelayMs as number) > MAX_KDS_COMPLETION_COUNTDOWN_SECONDS * 1000)) {
    return Response.json({ success: false, message: "조리 시작 취소 시각을 확인할 수 없습니다." }, { status: 400 });
  }
  if (["CANCEL_COMPLETION", "FINALIZE_COMPLETION"].includes(String(body.action)) &&
    !(typeof body.expectedRequestAtMs === "number" && Number.isSafeInteger(body.expectedRequestAtMs) && body.expectedRequestAtMs >= 0)) {
    return Response.json({ success: false, message: "완료 요청 시각이 올바르지 않습니다." }, { status: 400 });
  }
  try {
    const expected = {
      status: body.expectedStatus as "WAITING" | "COOKING" | "DONE",
      changedAtMs: body.expectedChangedAtMs as number | null,
    };
    if (body.action === "SIMPLE_COMPLETE" || body.action === "ADDON_COMPLETE") {
      const result = await completeWaitingKdsTask(taskId, expected, body.action === "ADDON_COMPLETE" ? "ADDON" : "SIMPLE");
      return Response.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "SET_BOIL_TIME") {
      const snapshots = body.boilTasks;
      const validSnapshot = (value: unknown): value is Parameters<typeof saveKdsBoilTime>[1][number] => {
        if (!value || typeof value !== "object") return false;
        const task = value as Record<string, unknown>;
        return Number.isSafeInteger(task.taskId) && Number(task.taskId) > 0 &&
          (task.changedAtMs === null || (Number.isSafeInteger(task.changedAtMs) && Number(task.changedAtMs) >= 0)) &&
          (task.boilTimeMinutes === null || isKdsPostCookTimerMinutes(task.boilTimeMinutes));
      };
      const minutes = body.postCookTimerMinutes;
      const settings = await getKdsCookingSettings();
      if (expected.status !== "COOKING" || !Array.isArray(snapshots) || !snapshots.length || snapshots.length > 1000 ||
        !snapshots.every(validSnapshot) || !snapshots.some(task => task.taskId === taskId && task.changedAtMs === expected.changedAtMs) ||
        !isKdsPostCookTimerMinutes(minutes) || !settings.boilTimeOptions.includes(minutes)) {
        return Response.json({ success: false, message: "조리중인 찌개와 선택 시간을 확인해 주세요." }, { status: 400 });
      }
      const result = await saveKdsBoilTime(taskId, snapshots, minutes);
      return Response.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "REQUEST_COMPLETION") {
      const countdownSeconds = await getKdsCompletionCountdownSeconds();
      if (body.completionInputButton !== undefined && !["MENU", "STATUS"].includes(String(body.completionInputButton))) {
        return Response.json({ success: false, message: "완료 요청 입력 종류가 올바르지 않습니다." }, { status: 400 });
      }
      if (body.potStatusCompletion === true && body.completionInputButton !== "STATUS") return Response.json({ success: false, message: "찌개 상태 버튼 요청을 확인해 주세요." }, { status: 400 });
      if (body.tableMenu !== undefined && (body.tableMenu !== true || body.completionInputButton !== "STATUS")) return Response.json({ success: false, message: "테이블 메뉴 완료 요청을 확인해 주세요." }, { status: 400 });
      const potDefault = body.potStatusCompletion === true || body.tableMenu === true ? (await getKdsCookingSettings()).defaultBoilTimeMinutes : undefined;
      const result = await requestKdsTaskCompletion(taskId, expected, body.postCookTimerMinutes as number | undefined,
        countdownSeconds, body.completionInputButton as "MENU" | "STATUS" | undefined, potDefault, body.tableMenu === true);
      return Response.json({ success: true, ...result, serverNowMs: Date.now() }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "CANCEL_COMPLETION") {
      const result = await cancelKdsTaskCompletion(taskId, body.expectedRequestAtMs as number);
      return Response.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "FINALIZE_COMPLETION") {
      const completed = await finalizeKdsTaskCompletion(taskId, body.expectedRequestAtMs as number, body.immediate === true);
      return Response.json({ success: true, completed }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "TIME" && expected.status !== "DONE") return Response.json({ success: false, message: "완료 요청을 통해 처리해야 합니다." }, { status: 400 });
    const dbStartedAt = performance.now();
    const startUndoWindowMs = kdsStartUndoWindowMs(await getKdsCompletionCountdownSeconds());
    const updated = await updateKdsTask(taskId, body.action as "MENU" | "STATUS" | "TIME" | "ACK", expected,
      undefined, body.queuedUndoDelayMs as number | undefined, startUndoWindowMs);
    return Response.json({ success: true, ...updated }, { headers: { "Cache-Control": "no-store",
      "Server-Timing": `kds-db;dur=${(performance.now() - dbStartedAt).toFixed(1)}` } });
  } catch (error) {
    if (error instanceof KdsActionError) {
      return Response.json({ success: false, message: error.message }, { status: error.statusCode });
    }
    logUnexpectedKdsError(error, taskId, body.action, requestStartedAt);
    return Response.json({ success: false, message: "조리 상태를 변경하지 못했습니다." }, { status: 500 });
  }
}
