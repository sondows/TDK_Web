import "server-only";

import { and, eq, inArray, or } from "drizzle-orm";
import type { db } from "@/db";
import { diningTables, tableSessionMerges, tableSessions } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type VisitScope = { tableIds?: number[]; sessionIds?: number[]; groupIds?: number[] };
const sortedIds = (ids: Iterable<number>) => [...new Set(ids)].sort((a, b) => a - b);

export class OrderVisitScopeChanged extends Error {
  constructor() {
    super("테이블 또는 이용 회차가 변경되었습니다. 최신 정보를 확인해 주세요.");
  }
}

export async function readOrderVisitScope(tx: Tx, scope: VisitScope) {
  const sessionIds = new Set(scope.sessionIds);
  const groupIds = new Set(scope.groupIds);
  const tableIds = scope.tableIds ?? [];

  // A merged source may also belong to a party. Follow both sides of each active
  // merge and all open party members so overlapping operations lock the same rows.
  for (;;) {
    const condition = or(
      sessionIds.size ? inArray(tableSessions.sessionId, [...sessionIds]) : undefined,
      tableIds.length ? and(eq(tableSessions.status, "OPEN"), inArray(tableSessions.tableId, tableIds)) : undefined,
      groupIds.size ? and(eq(tableSessions.status, "OPEN"), inArray(tableSessions.groupId, [...groupIds])) : undefined,
    );
    const sessions = condition ? await tx.select({
      id: tableSessions.sessionId, tableId: tableSessions.tableId,
      status: tableSessions.status, groupId: tableSessions.groupId,
    }).from(tableSessions).where(condition).orderBy(tableSessions.sessionId) : [];
    const sessionCount = sessionIds.size;
    const groupCount = groupIds.size;
    for (const session of sessions) {
      sessionIds.add(session.id);
      if (session.status === "OPEN" && session.groupId !== null) groupIds.add(session.groupId);
    }
    const ids = sessions.map(session => session.id);
    const merges = ids.length ? await tx.select({
      id: tableSessionMerges.mergeId,
      source: tableSessionMerges.sourceSessionId,
      destination: tableSessionMerges.destinationSessionId,
    }).from(tableSessionMerges).where(and(eq(tableSessionMerges.status, "ACTIVE"),
      or(inArray(tableSessionMerges.sourceSessionId, ids), inArray(tableSessionMerges.destinationSessionId, ids))))
      .orderBy(tableSessionMerges.mergeId) : [];
    for (const merge of merges) {
      sessionIds.add(merge.source);
      sessionIds.add(merge.destination);
    }
    if (sessionCount === sessionIds.size && groupCount === groupIds.size) return { sessions, merges };
  }
}

/** Enter with READ COMMITTED and before acquiring any visit or order locks. */
export async function lockOrderVisits(tx: Tx, scope: VisitScope) {
  const before = await readOrderVisitScope(tx, scope);
  const tableIds = sortedIds([
    ...(scope.tableIds ?? []),
    ...before.sessions.flatMap(session => session.tableId === null ? [] : [session.tableId]),
  ]);
  // Primary key point reads make the lock order independent of the query plan.
  for (const id of tableIds) {
    await tx.select({ id: diningTables.tableId }).from(diningTables)
      .where(eq(diningTables.tableId, id)).for("update");
  }
  for (const id of sortedIds(before.sessions.map(session => session.id))) {
    await tx.select({ id: tableSessions.sessionId }).from(tableSessions)
      .where(eq(tableSessions.sessionId, id)).for("update");
  }
  const after = await readOrderVisitScope(tx, scope);
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new OrderVisitScopeChanged();
}
