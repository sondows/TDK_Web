import "server-only";
import { createHash } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { qrVisitSessions } from "@/db/schema";
import { resolveQrOrderRequest } from "@/lib/qr-order-auth";
import { QR_VISIT_COOKIE, readRequestCookie } from "@/lib/qr-visit-session";

/** Resolve only existing credentials; never create or extend an anonymous visit. */
export async function resolveAiCustomerAccess(request: Request, tx?: Pick<typeof db, "select">) {
  const member = await resolveQrOrderRequest(request, false, tx);
  if (member && !member.isTest) return { type: "TABLE" as const, subjectId: member.qrSessionId, tableId: member.tableId };
  let token: string | null;
  try { token = readRequestCookie(request, QR_VISIT_COOKIE); } catch { return null; }
  if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const query = (tx ?? db).select({ id: qrVisitSessions.visitorId }).from(qrVisitSessions)
    .where(and(eq(qrVisitSessions.tokenHash, tokenHash), isNull(qrVisitSessions.revokedAt), gt(qrVisitSessions.expiresAt, sql`CURRENT_TIMESTAMP`))).limit(1);
  const [visitor] = tx ? await query.for("update") : await query;
  if (!visitor || !Number.isSafeInteger(Number(visitor.id)) || Number(visitor.id) < 1) return null;
  return { type: "EXTERNAL" as const, subjectId: Number(visitor.id) };
}
