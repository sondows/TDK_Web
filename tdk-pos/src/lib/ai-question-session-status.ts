import "server-only";
import type { RowDataPacket } from "mysql2";
import { pool } from "@/db";
import { resolveQrOrderRequest } from "@/lib/qr-order-auth";
import { getQuestionLimits } from "@/lib/ai-question-limits";

/** Session identity comes solely from the authenticated QR request, never a client session id. */
export async function getQuestionSessionStatus(request: Request) {
  const member = await resolveQrOrderRequest(request);
  if (!member || !member.canViewOrders || member.sessionId === null) throw new Error("SESSION_UNCONFIRMED");
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT COALESCE(c.call_count,0) AS used FROM table_sessions s
    LEFT JOIN ai_question_session_counts c ON c.session_id=s.session_id
    WHERE s.session_id=? AND s.table_id=? AND s.status='OPEN' AND s.session_kind='DINE_IN'`, [member.sessionId, member.tableId]);
  if (rows.length !== 1) throw new Error("SESSION_UNCONFIRMED");
  const used = Number(rows[0].used), { session: limit } = await getQuestionLimits();
  if (!Number.isSafeInteger(used) || used < 0) throw new Error("QUESTION_STATUS_UNAVAILABLE");
  return { used, limit, remaining: limit === null ? null : Math.max(0, limit - used), configured: limit !== null, enforcement: "NOT_ENFORCED" as const };
}
