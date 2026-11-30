import { and, eq, exists, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { qrOrderAuthAttempts, qrOrders, qrSessions, qrTableOrderClaims, tableSessions } from "@/db/schema";
import { classifyQrRepresentativePermission, sameQrClaimIdentity, type QrRepresentativePermission } from "@/lib/qr-table-order-claim-policy";

type Tx = Parameters<Parameters<typeof import("@/db").db.transaction>[0]>[0];
export type QrOrderClaim = typeof qrTableOrderClaims.$inferSelect;
export type QrOrderClaimIdentity = {
  tableId: number;
  representativeQrSessionId: number;
  firstQrOrderId: number;
};

const claimVisit = and(eq(tableSessions.sessionId, qrTableOrderClaims.tableSessionId),
  eq(tableSessions.tableId, qrTableOrderClaims.tableId), eq(tableSessions.sessionKind, "DINE_IN"));
const finishedVisit = inArray(tableSessions.status, ["CLOSED", "CANCELLED"]);

export async function readQrTableOrderClaimStatus(tableId: number) {
  const [row] = await db.select({
    state: qrTableOrderClaims.state,
    representativeQrSessionId: qrTableOrderClaims.representativeQrSessionId,
    tableSessionId: qrTableOrderClaims.tableSessionId,
    visitStatus: tableSessions.status,
    visitFinished: sql<number>`CASE WHEN ${finishedVisit} THEN 1 ELSE 0 END`,
  }).from(qrTableOrderClaims).leftJoin(tableSessions, claimVisit)
    .where(eq(qrTableOrderClaims.tableId, tableId)).limit(1);
  return row?.state === "CONFIRMED" && Number(row.visitFinished) === 1 ? null : row ?? null;
}

/** Callers acquire the dining_tables row lock before calling these helpers. */
export async function getQrTableOrderClaim(tx: Pick<Tx, "select">, tableId: number): Promise<QrOrderClaim | null> {
  const [claim] = await tx.select().from(qrTableOrderClaims).where(eq(qrTableOrderClaims.tableId, tableId)).for("update").limit(1);
  return claim ?? null;
}

/** Remove legacy leftovers only when the associated visit is proven to have ended. */
export async function getCurrentQrTableOrderClaim(tx: Pick<Tx, "select" | "delete">, tableId: number) {
  const claim = await getQrTableOrderClaim(tx, tableId);
  if (claim?.state !== "CONFIRMED") return claim;
  const [released] = await tx.delete(qrTableOrderClaims).where(and(
    eq(qrTableOrderClaims.tableId, tableId),
    eq(qrTableOrderClaims.state, "CONFIRMED"),
    exists(tx.select({ one: sql`1` }).from(tableSessions).where(and(claimVisit, finishedVisit))),
  ));
  return released.affectedRows === 1 ? null : claim;
}

const sameIdentity = sameQrClaimIdentity;

function isDuplicateKey(error: unknown): boolean {
  const candidate = error as { code?: string; cause?: { code?: string } } | null;
  return candidate?.code === "ER_DUP_ENTRY" || candidate?.cause?.code === "ER_DUP_ENTRY";
}

function ignoreMissingClaimStorage(error: unknown) {
  const candidate = error as { code?: string; cause?: { code?: string } } | null;
  const code = candidate?.cause?.code ?? candidate?.code;
  if (code !== "ER_NO_SUCH_TABLE" && code !== "ER_BAD_FIELD_ERROR") throw error;
}

export async function createQrTableOrderClaim(tx: Tx, identity: QrOrderClaimIdentity, tableSessionId: number | null = null) {
  const existing = await getQrTableOrderClaim(tx, identity.tableId);
  if (existing) return sameIdentity(existing, identity) ? "EXISTING" as const : "CONFLICT" as const;
  const [customer] = await tx.select({ tableId: qrSessions.tableId, status: qrSessions.status }).from(qrSessions)
    .where(eq(qrSessions.qrSessionId, identity.representativeQrSessionId)).limit(1);
  const [firstOrder] = await tx.select({ qrSessionId: qrOrders.qrSessionId, status: qrOrders.status }).from(qrOrders)
    .where(eq(qrOrders.qrOrderId, identity.firstQrOrderId)).limit(1);
  if (!customer || Number(customer.tableId) !== identity.tableId || customer.status !== "ACTIVE" ||
    !firstOrder || Number(firstOrder.qrSessionId) !== identity.representativeQrSessionId || firstOrder.status !== "PENDING")
    return "INVALID" as const;
  if (tableSessionId !== null) {
    const [visit] = await tx.select({ tableId: tableSessions.tableId, status: tableSessions.status, kind: tableSessions.sessionKind })
      .from(tableSessions).where(eq(tableSessions.sessionId, tableSessionId)).limit(1);
    if (!visit || Number(visit.tableId) !== identity.tableId || visit.status !== "OPEN" || visit.kind !== "DINE_IN") return "INVALID" as const;
  }
  try {
    await tx.insert(qrTableOrderClaims).values({ ...identity, tableSessionId, state: "PENDING" });
    return "CREATED" as const;
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const winner = await getQrTableOrderClaim(tx, identity.tableId);
    return winner && sameIdentity(winner, identity) ? "EXISTING" as const : "CONFLICT" as const;
  }
}

export async function confirmQrTableOrderClaim(tx: Tx, identity: QrOrderClaimIdentity, tableSessionId: number) {
  const [firstOrder] = await tx.select({ qrSessionId: qrOrders.qrSessionId, status: qrOrders.status, acceptedOrderId: qrOrders.acceptedOrderId })
    .from(qrOrders).where(eq(qrOrders.qrOrderId, identity.firstQrOrderId)).limit(1);
  const [visit] = await tx.select({ tableId: tableSessions.tableId, status: tableSessions.status, kind: tableSessions.sessionKind })
    .from(tableSessions).where(eq(tableSessions.sessionId, tableSessionId)).limit(1);
  if (!firstOrder || Number(firstOrder.qrSessionId) !== identity.representativeQrSessionId || firstOrder.status !== "ACCEPTED" ||
    firstOrder.acceptedOrderId === null || !visit || Number(visit.tableId) !== identity.tableId || visit.status !== "OPEN" || visit.kind !== "DINE_IN")
    return "INVALID" as const;
  const [result] = await tx.update(qrTableOrderClaims).set({ state: "CONFIRMED", tableSessionId, confirmedAt: new Date() })
    .where(and(eq(qrTableOrderClaims.tableId, identity.tableId),
      eq(qrTableOrderClaims.representativeQrSessionId, identity.representativeQrSessionId),
      eq(qrTableOrderClaims.firstQrOrderId, identity.firstQrOrderId), eq(qrTableOrderClaims.state, "PENDING")));
  if (result.affectedRows === 1) return "CONFIRMED" as const;
  const current = await getQrTableOrderClaim(tx, identity.tableId);
  return current && sameIdentity(current, identity) && current.state === "CONFIRMED" &&
    Number(current.tableSessionId) === tableSessionId ? "EXISTING" as const : "CONFLICT" as const;
}

export async function releasePendingQrTableOrderClaim(tx: Tx, identity: QrOrderClaimIdentity) {
  const [firstOrder] = await tx.select({ status: qrOrders.status }).from(qrOrders).where(eq(qrOrders.qrOrderId, identity.firstQrOrderId)).limit(1);
  if (!firstOrder || !["REJECTED", "CANCELLED"].includes(firstOrder.status)) return false;
  const [result] = await tx.delete(qrTableOrderClaims).where(and(eq(qrTableOrderClaims.tableId, identity.tableId),
    eq(qrTableOrderClaims.representativeQrSessionId, identity.representativeQrSessionId),
    eq(qrTableOrderClaims.firstQrOrderId, identity.firstQrOrderId), eq(qrTableOrderClaims.state, "PENDING")));
  return result.affectedRows === 1;
}

export async function releaseCompletedQrTableOrderClaim(tx: Tx, tableId: number, tableSessionId: number) {
  const [visit] = await tx.select({ tableId: tableSessions.tableId, status: tableSessions.status }).from(tableSessions)
    .where(eq(tableSessions.sessionId, tableSessionId)).limit(1);
  if (!visit || Number(visit.tableId) !== tableId || visit.status !== "CLOSED") return false;
  const [result] = await tx.delete(qrTableOrderClaims).where(and(eq(qrTableOrderClaims.tableId, tableId),
    eq(qrTableOrderClaims.tableSessionId, tableSessionId), eq(qrTableOrderClaims.state, "CONFIRMED")));
  return result.affectedRows === 1;
}

/** Called inside the same transaction that closes the table sessions and customer QR sessions. */
export async function finishQrOrderAuthorizationForClosedVisits(
  tx: Tx, sessionIds: number[], tableIds: number[], qrSessionIds: number[],
) {
  if (!sessionIds.length || !tableIds.length) return;
  const attemptScope = or(inArray(qrOrderAuthAttempts.tableSessionIdAtAuth, sessionIds),
    ...(qrSessionIds.length ? [inArray(qrOrderAuthAttempts.qrSessionId, qrSessionIds)] : []));
  // Older schemas can still close visits. A TV outage does not skip existing claim cleanup.
  await tx.update(qrOrderAuthAttempts).set({ state: "BLOCKED" }).where(and(
    inArray(qrOrderAuthAttempts.tableId, tableIds), inArray(qrOrderAuthAttempts.state, ["PENDING", "VERIFIED"]), attemptScope,
  )).catch(ignoreMissingClaimStorage);
  await tx.delete(qrTableOrderClaims).where(and(inArray(qrTableOrderClaims.tableId, tableIds),
    or(inArray(qrTableOrderClaims.tableSessionId, sessionIds), isNull(qrTableOrderClaims.tableSessionId))))
    .catch(ignoreMissingClaimStorage);
}

export async function getQrRepresentativePermission(tx: Tx, tableId: number, qrSessionId: number): Promise<QrRepresentativePermission> {
  const claim = await getQrTableOrderClaim(tx, tableId);
  return classifyQrRepresentativePermission(claim, qrSessionId);
}
