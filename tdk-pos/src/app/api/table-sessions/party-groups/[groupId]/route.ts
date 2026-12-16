import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { lockOrderVisits, OrderVisitScopeChanged } from "@/lib/order-visit-lock";
import { auditLogs, customers, diningTables, partyGroups, tableSessions } from "@/db/schema";
import { getCurrentStaff } from "@/lib/auth";
import { preparePartyMembershipChange, readPartyGroup } from "@/lib/party-group-store";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Context = { params: Promise<{ groupId: string }> };
const headers = { "Cache-Control": "no-store" };
const failure = (message: string, status: number) => Response.json({ success: false, message }, { status, headers });
const changed = () => failure("일행 정보가 변경되었습니다. 새로고침 후 다시 선택해 주세요.", 409);
const validId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const validCustomerId = (value: unknown): value is number | null => value === null || validId(value);

async function loadParty(tx: Tx, groupId: number, lock: boolean) {
  if (lock) await lockOrderVisits(tx, { groupIds: [groupId] });
  const sessionQuery = () => tx.select({ sessionId: tableSessions.sessionId, tableId: tableSessions.tableId })
    .from(tableSessions).where(and(eq(tableSessions.groupId, groupId), eq(tableSessions.status, "OPEN"),
      eq(tableSessions.sessionKind, "DINE_IN"))).orderBy(asc(tableSessions.sessionId));
  const sessions = await sessionQuery();
  const group = await readPartyGroup(tx, groupId, lock);
  const currentSessions = lock ? await sessionQuery() : sessions;
  const consistent = sessions.length === currentSessions.length && sessions.every((session, index) =>
    session.sessionId === currentSessions[index].sessionId && session.tableId === currentSessions[index].tableId);
  const tableIds = sessions.flatMap(session => session.tableId === null ? [] : [session.tableId]);
  const tables = tableIds.length ? await tx.select({ tableId: diningTables.tableId, tableNo: diningTables.tableNo })
    .from(diningTables).where(and(inArray(diningTables.tableId, tableIds), eq(diningTables.isActive, 1))) : [];
  const activeTableIds = new Set(tables.map(table => table.tableId));
  const sessionIds = sessions.filter(session => session.tableId !== null && activeTableIds.has(session.tableId)).map(session => session.sessionId);
  return { group, customerId: group?.customerId ?? null, sessionIds, tables, consistent, sessions };
}

async function recordChange(tx: Tx, staffId: number, groupId: number, previousCustomerId: number | null, customerId: number | null, reason: "SELECTION" | "PARTY_RELEASE") {
  await tx.insert(auditLogs).values({ staffId, entityType: "PARTY_GROUP", entityId: groupId,
    actionType: "PARTY_CUSTOMER_CHANGED", description: JSON.stringify({ previousCustomerId, customerId, reason }) });
}

async function manage(request: Request, { params }: Context) {
  const currentStaff = await getCurrentStaff();
  if (!currentStaff) return failure("POS 직원 로그인이 필요합니다.", 401);
  const groupId = Number((await params).groupId);
  if (!validId(groupId)) return failure("유효한 일행 정보가 필요합니다.", 400);

  const action = request.method;
  const body = action === "PATCH" ? await request.json().catch(() => null) as {
    customerId?: unknown;
    expectedCustomerId?: unknown;
    sessionIds?: unknown;
  } | null : null;
  const sessionIds = body?.sessionIds;
  const customerId = body?.customerId;
  const expectedCustomerId = body?.expectedCustomerId;
  const validSelection = Array.isArray(sessionIds) && sessionIds.length >= 2 && sessionIds.every(validId)
    && new Set(sessionIds).size === sessionIds.length && validCustomerId(customerId) && validCustomerId(expectedCustomerId);
  if (action === "PATCH" && !validSelection) return failure("일행과 고객 선택 정보를 확인해 주세요.", 400);

  try {
    return await db.transaction(async tx => {
      const party = await loadParty(tx, groupId, action !== "GET");
      if (!party.group) return failure("일행 정보를 찾을 수 없습니다.", 404);
      if (!party.consistent || party.group.status !== "ACTIVE" || party.sessionIds.length < 2) return changed();

      if (action === "DELETE") {
        if (!await preparePartyMembershipChange(tx, party.sessions.map(session => session.sessionId))) {
          return failure("일행에 승인된 결제가 있습니다. 기존 결제를 취소한 뒤 일행을 해제해 주세요.", 409);
        }
        await tx.update(tableSessions).set({ groupId: null })
          .where(and(eq(tableSessions.groupId, groupId), eq(tableSessions.status, "OPEN")));
        await tx.update(partyGroups).set({ status: "RELEASED", releasedAt: sql`CURRENT_TIMESTAMP`,
          ...(party.group.hasCustomerColumn ? { partyCustomerId: null } : {}) })
          .where(eq(partyGroups.groupId, groupId));
        if (party.customerId !== null) {
          await recordChange(tx, currentStaff.staffId, groupId, party.customerId, null, "PARTY_RELEASE");
        }
        return Response.json({ success: true, tableNos: party.tables.map(table => table.tableNo).sort((a, b) => a.localeCompare(b, "ko", { numeric: true })) }, { headers });
      }

      if (!party.group.hasCustomerColumn) return failure("이 환경에서는 일행 고객을 지정할 수 없습니다.", 503);

      if (action === "PATCH" && validSelection) {
        if (sessionIds.length !== party.sessionIds.length || party.sessionIds.some(id => !sessionIds.includes(id))
          || expectedCustomerId !== party.customerId) return changed();
        if (customerId !== null) {
          const [customer] = await tx.select({ id: customers.customerId }).from(customers)
            .where(and(eq(customers.customerId, customerId), eq(customers.isActive, 1))).for("update").limit(1);
          if (!customer) return failure("선택할 수 있는 고객을 찾지 못했습니다.", 404);
        }
        if (customerId !== party.customerId) {
          await tx.update(partyGroups).set({ partyCustomerId: customerId }).where(eq(partyGroups.groupId, groupId));
          await recordChange(tx, currentStaff.staffId, groupId, party.customerId, customerId, "SELECTION");
        }
      }
      const assignedId = validSelection ? customerId : party.customerId;
      const [customer] = assignedId === null ? [] : await tx.select({ name: customers.name })
        .from(customers).where(eq(customers.customerId, assignedId)).limit(1);
      return Response.json({ success: true, party: { groupId, sessionIds: party.sessionIds, customerId: assignedId, customerName: customer?.name.trim() || null } }, { headers });
    }, { isolationLevel: action === "GET" ? "repeatable read" : "read committed" });
  } catch (error) {
    if (error instanceof OrderVisitScopeChanged) return changed();
    const cause = error as { code?: string; cause?: { code?: string } };
    const code = cause.cause?.code ?? cause.code;
    if (code === "ER_LOCK_DEADLOCK" || code === "ER_LOCK_WAIT_TIMEOUT") return changed();
    console.error("POS party group request failed", { action, code });
    return failure("일행 정보를 처리하지 못했습니다.", 500);
  }
}

export const GET = manage;
export const PATCH = manage;
export const DELETE = manage;
