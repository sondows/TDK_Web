import "server-only";

import { and, asc, eq, inArray, like, sql } from "drizzle-orm";
import type { db } from "@/db";
import { menus, orderItemCancellations, orderItems, orders, promotionEvents, promotions, tableSessions } from "@/db/schema";
import { lockOrderVisits, OrderVisitScopeChanged } from "@/lib/order-visit-lock";
import { promotionAvailability } from "@/lib/promotion-admin-model";
import { calculatePromotion, type PromotionLine, type PromotionRule } from "@/lib/promotion-engine";

export type PromotionTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type NamedRule = PromotionRule & { name: string };
type SaleLine = { menuId: number; quantity: number; unitPrice: number };
type StoredEvent = typeof promotionEvents.$inferSelect;
type EventSnapshot = {
  orderId: number;
  appliedAt: string;
  orderItemIds: number[];
  unitPrice: number;
  quantity: number;
  gross: number;
  discount: number;
  finalAmount: number;
  additionalDiscount: number;
  adjustmentDelta: number;
};
type Bucket = { rule: NamedRule; unitPrice: number; itemIds: Set<number>; recordedDiscount: number };

const eventPrefix = "promo:order:";
const bucketKey = (rule: PromotionRule, unitPrice: number) => `${rule.id}:${rule.revision}:${unitPrice}`;
const wholeWon = (price: number) => Number.isSafeInteger(price) && price >= 0;

export async function lockOrderMenus(tx: PromotionTx, menuIds: number[]) {
  // Stage 2 saves a new rule version under an exclusive lock on these same rows.
  await tx.execute(sql`SELECT menu_id FROM menus WHERE ${inArray(menus.menuId, menuIds)}
    ORDER BY menu_id LOCK IN SHARE MODE`);
}

export async function lockOrderItemSessions(tx: PromotionTx, itemIds: number[], currentSessionId?: number) {
  const readSources = () => tx.select({ itemId: orderItems.orderItemId, sessionId: orders.sessionId }).from(orderItems)
    .innerJoin(orders, eq(orders.orderId, orderItems.orderId)).where(inArray(orderItems.orderItemId, itemIds))
    .orderBy(orderItems.orderItemId);
  const before = await readSources();
  const sessionIds = before.map(row => row.sessionId);
  if (currentSessionId) sessionIds.push(currentSessionId);
  await lockOrderVisits(tx, { sessionIds });
  const after = await readSources();
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new OrderVisitScopeChanged();
}

export async function findOpenPromotionSession(tx: PromotionTx, tableId: number, sessionId: number | null) {
  const sessions = await tx.select({ id: tableSessions.sessionId }).from(tableSessions).where(and(
    eq(tableSessions.tableId, tableId), eq(tableSessions.status, "OPEN"), eq(tableSessions.sessionKind, "DINE_IN"),
  )).limit(2);
  return sessions.length === 1 && (sessionId === null || sessions[0].id === sessionId) ? sessions[0].id : null;
}

async function loadPromotionOrderLines(tx: PromotionTx, sessionId: number, menuIds?: number[]) {
  const rows = await tx.select({
    itemId: orderItems.orderItemId, orderId: orders.orderId, sessionId: orders.sessionId,
    menuId: orderItems.menuId, orderStatus: orders.status, itemType: orderItems.itemType,
    quantity: orderItems.qty, unitPrice: orderItems.unitPrice,
    cancelledQuantity: sql<number>`CASE WHEN ${orderItems.status} = 'CANCELLED' THEN ${orderItems.qty}
      ELSE COALESCE((SELECT SUM(c.cancelled_qty) FROM ${orderItemCancellations} c
      WHERE c.order_item_id = ${orderItems.orderItemId}), 0) END`,
  }).from(orderItems).innerJoin(orders, eq(orderItems.orderId, orders.orderId))
    .where(and(eq(orders.sessionId, sessionId), eq(orderItems.itemType, "NORMAL"),
      inArray(orders.status, ["ACCEPTED", "COMPLETED"]), menuIds ? inArray(orderItems.menuId, menuIds) : undefined));
  return rows.map(row => ({
    ...row, unitPrice: Number(row.unitPrice), cancelledQuantity: Number(row.cancelledQuantity),
  }));
}

async function listPromotionEvents(tx: PromotionTx, sessionId: number) {
  return tx.select().from(promotionEvents).where(and(
    eq(promotionEvents.sessionId, sessionId), like(promotionEvents.requestKey, eventPrefix + "%"),
  )).orderBy(asc(promotionEvents.eventId));
}

function historyBuckets(events: StoredEvent[]) {
  const buckets = new Map<string, Bucket>();
  for (const event of events) {
    const rule = JSON.parse(event.ruleSnapshot) as NamedRule;
    const snapshot = JSON.parse(event.priceSnapshot) as EventSnapshot;
    const key = bucketKey(rule, snapshot.unitPrice);
    const bucket = buckets.get(key) ?? { rule, unitPrice: snapshot.unitPrice, itemIds: new Set<number>(), recordedDiscount: 0 };
    for (const itemId of snapshot.orderItemIds) bucket.itemIds.add(itemId);
    bucket.recordedDiscount += event.discountDelta;
    buckets.set(key, bucket);
  }
  return buckets;
}

function calculateBucket(rule: NamedRule, lines: PromotionLine[], sessionId: number, at: Date) {
  // Recorded item membership already establishes eligibility at acceptance.
  return calculatePromotion({ ...rule, enabled: true, startsAt: null, endsAt: null }, lines, sessionId, at, 0);
}

async function eligibleRules(tx: PromotionTx, menuIds: number[]) {
  const sortedIds = [...new Set(menuIds)].sort((a, b) => a - b);
  const menuRows = await tx.select({ id: menus.menuId, price: menus.price, active: menus.isActive })
    .from(menus).where(inArray(menus.menuId, sortedIds)).orderBy(asc(menus.menuId));
  const at = new Date();
  const rows = await tx.select({
    id: promotions.promotionId, name: promotions.name, revision: promotions.revision,
    menuId: promotions.menuId, kind: promotions.kind, enabled: promotions.enabled,
    startsAt: sql<string | null>`DATE_FORMAT(${promotions.startsAt}, '%Y-%m-%dT%H:%i:%s+09:00')`,
    endsAt: sql<string | null>`DATE_FORMAT(${promotions.endsAt}, '%Y-%m-%dT%H:%i:%s+09:00')`,
    buyQuantity: promotions.buyQuantity, rewardQuantity: promotions.rewardQuantity, value: promotions.value,
  }).from(promotions).where(and(inArray(promotions.menuId, sortedIds), eq(promotions.enabled, 1)));
  const matches = new Map<number, NamedRule[]>();
  const menuById = new Map(menuRows.map(menu => [menu.id, menu]));
  for (const row of rows) {
    const menu = menuById.get(row.menuId);
    if (!menu) continue;
    const rule = { ...row, enabled: row.enabled === 1, buyQuantity: row.buyQuantity ?? undefined,
      rewardQuantity: row.rewardQuantity ?? undefined, value: row.value ?? undefined };
    if (promotionAvailability(rule, { active: menu.active === 1, price: Number(menu.price) }, at) !== "ACTIVE") continue;
    const choices = matches.get(rule.menuId) ?? [];
    choices.push(rule);
    matches.set(rule.menuId, choices);
  }
  const rules = new Map<number, NamedRule>();
  for (const [menuId, choices] of matches) if (choices.length === 1) rules.set(menuId, choices[0]);
  return { rules, at };
}

async function appendPromotionEvent(tx: PromotionTx, event: typeof promotionEvents.$inferInsert) {
  // The caller owns the session lock. A database key is the last line of defense.
  await tx.insert(promotionEvents).values(event);
}

/** The caller holds the OPEN session and menu locks and commits the order and ledger together. */
export async function recordOrderPromotions(tx: PromotionTx, sessionId: number, orderId: number, menuIds: number[]) {
  if (!menuIds.length) return [];
  const { rules, at } = await eligibleRules(tx, menuIds);
  if (!rules.size) return [];
  const events = await listPromotionEvents(tx, sessionId);
  const historical = historyBuckets(events);
  const lines = await loadPromotionOrderLines(tx, sessionId, [...rules.keys()]);
  const additions = new Map<string, { rule: NamedRule; unitPrice: number; lines: PromotionLine[] }>();
  for (const line of lines) {
    const rule = rules.get(line.menuId);
    if (!rule || line.orderId !== orderId || !wholeWon(line.unitPrice)) continue;
    const key = bucketKey(rule, line.unitPrice);
    const bucket = additions.get(key) ?? { rule, unitPrice: line.unitPrice, lines: [] };
    bucket.lines.push(line);
    additions.set(key, bucket);
  }
  const results = [];
  for (const [key, addition] of additions) {
    const { rule, unitPrice, lines: newLines } = addition;
    const requestKey = `${eventPrefix}${orderId}:${key}`;
    const existing = events.find(event => event.requestKey === requestKey);
    if (existing) {
      results.push(JSON.parse(existing.priceSnapshot) as EventSnapshot);
      continue;
    }
    const history = historical.get(key);
    const priorLines = lines.filter(line => history?.itemIds.has(line.itemId)).map(line => ({ ...line, unitPrice }));
    const before = calculateBucket(rule, priorLines, sessionId, at);
    const after = calculateBucket(rule, [...priorLines, ...newLines], sessionId, at);
    const snapshot: EventSnapshot = {
      orderId, appliedAt: at.toISOString(), orderItemIds: newLines.map(line => line.itemId).sort((a, b) => a - b), unitPrice,
      quantity: after.quantity, gross: after.gross, discount: after.discount, finalAmount: after.finalAmount,
      additionalDiscount: after.discount - before.discount,
      adjustmentDelta: before.discount - (history?.recordedDiscount ?? 0),
    };
    await appendPromotionEvent(tx, {
      requestKey, promotionId: rule.id, sessionId, menuId: rule.menuId, orderItemId: snapshot.orderItemIds[0],
      ruleSnapshot: JSON.stringify(rule), priceSnapshot: JSON.stringify(snapshot), discountedQuantity: after.discountedQuantity,
      discountDelta: snapshot.additionalDiscount + snapshot.adjustmentDelta, eventType: "APPLY",
    });
    results.push(snapshot);
  }
  return results;
}

export async function readSessionPromotionSummary(tx: PromotionTx, sessionId: number) {
  const events = await listPromotionEvents(tx, sessionId);
  const buckets = historyBuckets(events);
  const lines = buckets.size ? await loadPromotionOrderLines(tx, sessionId) : [];
  const at = new Date();
  const rules = [...buckets.values()].map(bucket => {
    const matching = lines.filter(line => bucket.itemIds.has(line.itemId)).map(line => ({ ...line, unitPrice: bucket.unitPrice }));
    const result = calculateBucket(bucket.rule, matching, sessionId, at);
    const recorded = events.filter(event => {
      const rule = JSON.parse(event.ruleSnapshot) as NamedRule;
      const snapshot = JSON.parse(event.priceSnapshot) as EventSnapshot;
      return bucketKey(rule, snapshot.unitPrice) === bucketKey(bucket.rule, bucket.unitPrice);
    }).map(event => ({ event, snapshot: JSON.parse(event.priceSnapshot) as EventSnapshot }));
    const attributed = matching.length === bucket.itemIds.size && matching.every(line => line.cancelledQuantity === 0) &&
      recorded.every(({ event, snapshot }) => event.eventType === "APPLY" && snapshot.adjustmentDelta === 0 &&
        snapshot.additionalDiscount >= 0 && event.discountDelta === snapshot.additionalDiscount) &&
      recorded.reduce((sum, entry) => sum + entry.snapshot.additionalDiscount, 0) === result.discount;
    const allocations = attributed ? recorded.filter(entry => entry.snapshot.additionalDiscount > 0).map(({ event, snapshot }) => ({
      eventId: event.eventId, orderId: snapshot.orderId, orderItemIds: snapshot.orderItemIds, amount: snapshot.additionalDiscount,
    })) : [];
    return { name: bucket.rule.name, promotionId: bucket.rule.id, menuId: bucket.rule.menuId,
      revision: bucket.rule.revision, unitPrice: bucket.unitPrice, allocations,
      unassignedAmount: attributed ? 0 : result.discount,
      quantity: result.quantity, discountedQuantity: result.discountedQuantity, discount: result.discount,
      adjustmentDelta: result.discount - bucket.recordedDiscount };
  });
  const [gross] = await tx.select({ gross: sql<string>`COALESCE(SUM(${orders.totalAmount}),0)` })
    .from(orders).where(and(eq(orders.sessionId, sessionId), inArray(orders.status, ["ACCEPTED", "COMPLETED"])));
  const discount = rules.reduce((sum, rule) => sum + rule.discount, 0);
  const adjustmentDelta = rules.reduce((sum, rule) => sum + rule.adjustmentDelta, 0);
  const grossAmount = Number(gross.gross);
  return { sessionId, gross: grossAmount, discount, adjustmentDelta, expectedAmount: Math.max(0, grossAmount - discount), rules };
}

/** Read-only proposal. Pending orders have no ledger membership until acceptance. */
export async function previewOrderPromotions(tx: PromotionTx, sessionId: number | null, items: SaleLine[]) {
  if (!items.length) return [];
  const { rules, at } = await eligibleRules(tx, items.map(item => item.menuId));
  if (!rules.size) return [];
  const buckets = sessionId ? historyBuckets(await listPromotionEvents(tx, sessionId)) : new Map<string, Bucket>();
  const lines = sessionId && buckets.size ? await loadPromotionOrderLines(tx, sessionId, [...rules.keys()]) : [];
  const proposed = new Map<string, { rule: NamedRule; lines: PromotionLine[] }>();
  const calculationSession = sessionId ?? 1;
  let nextId = lines.reduce((max, line) => Math.max(max, line.itemId), 0);
  for (const item of items) {
    const rule = rules.get(item.menuId);
    if (!rule || !wholeWon(item.unitPrice)) continue;
    const key = bucketKey(rule, item.unitPrice);
    const entry = proposed.get(key) ?? { rule, lines: [] };
    entry.lines.push({ ...item, itemId: ++nextId, orderId: 1, sessionId: calculationSession,
      orderStatus: "ACCEPTED", itemType: "NORMAL", cancelledQuantity: 0 });
    proposed.set(key, entry);
  }
  return [...proposed.entries()].map(([key, entry]) => {
    const bucket = buckets.get(key);
    const beforeLines = bucket ? lines.filter(line => bucket.itemIds.has(line.itemId))
      .map(line => ({ ...line, unitPrice: bucket.unitPrice })) : [];
    const before = calculateBucket(entry.rule, beforeLines, calculationSession, at);
    const after = calculateBucket(entry.rule, [...beforeLines, ...entry.lines], calculationSession, at);
    return { promotionId: entry.rule.id, menuId: entry.rule.menuId, unitPrice: entry.lines[0].unitPrice,
      name: entry.rule.name, revision: entry.rule.revision, quantity: after.quantity,
      discountedQuantity: after.discountedQuantity, discount: after.discount, additionalDiscount: after.discount - before.discount };
  });
}

/** Public menu names and conditions for the same currently eligible rules used by previews. */
export async function publicPromotionRules(tx: PromotionTx, menuIds: number[]) {
  if (!menuIds.length) return [];
  const { rules } = await eligibleRules(tx, menuIds);
  return [...rules.values()].map(rule => ({ promotionId: rule.id, menuId: rule.menuId, name: rule.name,
    kind: rule.kind, buyQuantity: rule.buyQuantity ?? null, rewardQuantity: rule.rewardQuantity ?? null,
    value: rule.value ?? null }));
}
