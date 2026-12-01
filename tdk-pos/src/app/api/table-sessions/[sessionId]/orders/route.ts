import { createHash } from "node:crypto";
import { and, eq, inArray, like } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";

import { db } from "@/db";
import { menuComponents, menuModifierGroups, menus, modifierGroups, modifierOptions, orderItemOptions, orderItems, orders, tableSessions } from "@/db/schema";
import { isQrMenuAddonGroupName } from "@/lib/qr-menu-addon-model";
import { getCurrentStaff } from "@/lib/auth";
import { getCurrentHosStaff } from "@/lib/hos-auth";
import { getPosLoginMode } from "@/lib/pos-login-mode";
import { syncRiceOrderItemStock } from "@/lib/rice-stock";
import { DailyOpeningRequiredError, ensureDailyOpeningCash } from "@/lib/daily-opening-cash";
import { hasConsistentPotSpiciness } from "@/lib/pos-pot-spiciness";
import { lockOrderMenus, readSessionPromotionSummary, recordOrderPromotions } from "@/lib/promotion-store";

type RequestedItem = { menuId: number; qty: number; isComplimentary: boolean; components: Array<{ menuComponentId: number; qty: number }>; options: Array<{ modifierOptionId: number; qty: number }> };
const CENTS_PER_UNIT = BigInt(100);

function decimalToCents(value: string) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new Error("Invalid menu price");
  const cents = BigInt(match[2]) * CENTS_PER_UNIT + BigInt((match[3] ?? "").padEnd(2, "0") || "0");
  return match[1] === "-" ? -cents : cents;
}

function centsToDecimal(value: bigint) {
  const absolute = value < BigInt(0) ? -value : value;
  return `${value < BigInt(0) ? "-" : ""}${absolute / CENTS_PER_UNIT}.${(absolute % CENTS_PER_UNIT).toString().padStart(2, "0")}`;
}

function parseRequestedItems(value: unknown): RequestedItem[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100) return null;
  const quantities = new Map<number, number>();
  const requested: RequestedItem[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const row = item as { menuId?: unknown; qty?: unknown; isComplimentary?: unknown; components?: unknown; options?: unknown };
    const menuId = Number(row.menuId);
    const qty = Number(row.qty);
    if (!Number.isSafeInteger(menuId) || menuId <= 0 || !Number.isInteger(qty) || qty <= 0 || qty > 1000) return null;
    const rawComponents = row.components;
    const components = rawComponents === undefined ? [] : Array.isArray(rawComponents) ? rawComponents.map(value => {
      const component = value as { menuComponentId?: unknown; qty?: unknown };
      return { menuComponentId: Number(component?.menuComponentId), qty: Number(component?.qty) };
    }) : null;
    const options = row.options === undefined ? [] : Array.isArray(row.options) ? row.options.map(value => {
      const option = value as { modifierOptionId?: unknown; qty?: unknown };
      return { modifierOptionId: Number(option?.modifierOptionId), qty: Number(option?.qty) };
    }) : null;
    if ((row.isComplimentary !== undefined && typeof row.isComplimentary !== "boolean") || components === null || components.length > 50 || components.some(component => !Number.isSafeInteger(component.menuComponentId) || component.menuComponentId <= 0 || !Number.isInteger(component.qty) || component.qty < 0 || component.qty > 1_000_000) || new Set(components.map(component => component.menuComponentId)).size !== components.length || options === null || options.length > 30 || options.some(option => !Number.isSafeInteger(option.modifierOptionId) || option.modifierOptionId <= 0 || !Number.isInteger(option.qty) || option.qty <= 0 || option.qty > 100) || new Set(options.map(option => option.modifierOptionId)).size !== options.length) return null;
    const nextQty = (quantities.get(menuId) ?? 0) + qty;
    if (!Number.isSafeInteger(nextQty) || nextQty > 1000) return null;
    quantities.set(menuId, nextQty);
    requested.push({ menuId, qty, isComplimentary: row.isComplimentary === true, components, options });
  }
  return requested;
}

type Context = { params: Promise<{ sessionId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const staff = await getCurrentStaff() ?? await getCurrentHosStaff();
  if (!staff && await getPosLoginMode() !== "SHARED") return Response.json({ success: false }, { status: 401 });
  const sessionId = Number((await params).sessionId);
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) return Response.json({ success: false }, { status: 400 });
  try {
    const promotion = await db.transaction(async tx => {
      const [session] = await tx.select({ id: tableSessions.sessionId }).from(tableSessions)
        .where(and(eq(tableSessions.sessionId, sessionId), eq(tableSessions.status, "OPEN"))).limit(1);
      return session ? readSessionPromotionSummary(tx, sessionId) : null;
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
    return Response.json({ success: true, promotion }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ success: false }, { status: 503 });
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const posStaff = await getCurrentStaff();
    const hosStaff = posStaff ? null : await getCurrentHosStaff();
    const currentStaff = posStaff ?? hosStaff;
    const sharedMode = await getPosLoginMode() === "SHARED";
    if (!currentStaff && !sharedMode) return Response.json({ success: false, message: "로그인이 필요합니다." }, { status: 401 });

    const sessionId = Number((await params).sessionId);
    const body = await request.json().catch(() => null) as { items?: unknown; requestId?: unknown } | null;
    const requestedItems = parseRequestedItems(body?.items);
    if (!Number.isSafeInteger(sessionId) || sessionId <= 0 || !requestedItems) return Response.json({ success: false, message: "주문 요청이 올바르지 않습니다." }, { status: 400 });
    const requestId = body?.requestId;
    if (requestId !== undefined && (typeof requestId !== "string" || !/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(requestId)))
      return Response.json({ success: false, message: "주문 요청 번호가 올바르지 않습니다." }, { status: 400 });
    const marker = requestId && `tdk-order-request:${requestId.toLowerCase()}:`;
    // POS order headers reserve note for this marker. Customer notes live in qr_orders.
    const note = marker ? marker + createHash("sha256").update(JSON.stringify(requestedItems)).digest("hex") : undefined;

    const result = await db.transaction(async tx => {
      if (!hosStaff) await ensureDailyOpeningCash(tx);
      const [session] = await tx.select({ status: tableSessions.status }).from(tableSessions)
        .where(eq(tableSessions.sessionId, sessionId)).for("update").limit(1);
      if (session && marker) {
        const [existing] = await tx.select({ orderId: orders.orderId, note: orders.note }).from(orders)
          .where(and(eq(orders.sessionId, sessionId), like(orders.note, marker + "%"))).limit(1);
        if (existing) {
          if (existing.note !== note) throw new OrderValidationError("같은 요청 번호에 다른 주문이 제출되었습니다.");
          return { orderId: existing.orderId, duplicate: true };
        }
      }
      if (session?.status !== "OPEN") throw new OrderValidationError("테이블 세션이 종료되었거나 존재하지 않습니다.");

      const menuIds = [...new Set(requestedItems.map(item => item.menuId))];
      await lockOrderMenus(tx, menuIds);
      const availableMenus = await tx.select({ menuId: menus.menuId, posName: menus.posName, price: menus.price, prepStationId: menus.prepStationId, kdsKind: menus.kdsKind, kdsGroupKey: menus.kdsGroupKey }).from(menus).where(and(inArray(menus.menuId, menuIds), eq(menus.isActive, 1)));
      if (availableMenus.length !== menuIds.length) throw new OrderValidationError("판매할 수 없는 메뉴가 포함되어 있습니다.");
      const menuById = new Map(availableMenus.map(menu => [menu.menuId, menu]));

      const optionIds = [...new Set(requestedItems.flatMap(item => item.options.map(option => option.modifierOptionId)))];
      const availableOptions = optionIds.length ? await tx.select({
        menuId: menuModifierGroups.menuId,
        modifierGroupId: menuModifierGroups.modifierGroupId,
        groupName: modifierGroups.posName,
        modifierOptionId: modifierOptions.modifierOptionId,
        optionName: modifierOptions.posName,
        priceDelta: modifierOptions.priceDelta,
      }).from(menuModifierGroups).innerJoin(modifierGroups, eq(modifierGroups.modifierGroupId, menuModifierGroups.modifierGroupId)).innerJoin(modifierOptions, eq(modifierOptions.modifierGroupId, menuModifierGroups.modifierGroupId))
        .where(and(inArray(menuModifierGroups.menuId, menuIds), inArray(modifierOptions.modifierOptionId, optionIds), eq(modifierOptions.isActive, 1))) : [];
      const optionByMenuAndId = new Map(availableOptions.filter(option => !isQrMenuAddonGroupName(option.groupName)).map(option => [`${option.menuId}:${option.modifierOptionId}`, option]));

      const componentMenu = alias(menus, "component_menu");
      const configuredComponents = await tx.select({
        menuComponentId: menuComponents.menuComponentId,
        parentMenuId: menuComponents.parentMenuId,
        componentMenuId: menuComponents.componentMenuId,
        itemName: componentMenu.posName,
        prepStationId: componentMenu.prepStationId,
        active: componentMenu.isActive,
        qtyPerUnit: menuComponents.qtyPerUnit,
        printOnReceipt: menuComponents.printOnReceipt,
      }).from(menuComponents).innerJoin(componentMenu, eq(componentMenu.menuId, menuComponents.componentMenuId)).where(inArray(menuComponents.parentMenuId, menuIds));
      const componentsByMenu = new Map<number, typeof configuredComponents>();
      configuredComponents.forEach(component => componentsByMenu.set(component.parentMenuId, [...(componentsByMenu.get(component.parentMenuId) ?? []), component]));

      let orderTotalCents = BigInt(0);
      const snapshots = requestedItems.map(requested => {
        const menu = menuById.get(requested.menuId);
        if (!menu) throw new OrderValidationError("메뉴를 찾을 수 없습니다.");
        const selectedGroups = new Set<number>();
        const options = requested.options.map(selected => {
          const option = optionByMenuAndId.get(`${menu.menuId}:${selected.modifierOptionId}`);
          if (!option || selectedGroups.has(option.modifierGroupId)) throw new OrderValidationError("메뉴 옵션이 변경되었습니다. 다시 선택해 주세요.");
          selectedGroups.add(option.modifierGroupId);
          return { ...option, qty: selected.qty };
        });
        const optionCents = options.reduce((sum, option) => sum + decimalToCents(option.priceDelta) * BigInt(option.qty), BigInt(0));
        const unitPriceCents = requested.isComplimentary ? BigInt(0) : decimalToCents(menu.price) + optionCents;
        if (unitPriceCents < BigInt(0)) throw new OrderValidationError("메뉴 옵션 금액을 확인해 주세요.");
        const menuAmountCents = unitPriceCents * BigInt(requested.qty);
        orderTotalCents += menuAmountCents;
        const configured = componentsByMenu.get(menu.menuId) ?? [];
        if (configured.some(component => component.active !== 1)) throw new OrderValidationError("사용할 수 없는 구성 메뉴가 포함되어 있습니다.");
        const requestedByComponent = new Map(requested.components.map(component => [component.menuComponentId, component.qty]));
        if (requested.components.length && (requested.components.length !== configured.length || configured.some(component => !requestedByComponent.has(component.menuComponentId)))) throw new OrderValidationError("구성 메뉴 설정이 변경되었습니다. 다시 시도해 주세요.");
        const components = configured.map(component => {
          const qty = requestedByComponent.has(component.menuComponentId) ? requestedByComponent.get(component.menuComponentId)! : component.qtyPerUnit * requested.qty;
          if (!Number.isSafeInteger(qty) || qty < 0 || qty > 1_000_000) throw new OrderValidationError("구성 메뉴 수량을 확인해 주세요.");
          return { ...component, qty };
        });
        return { menu, qty: requested.qty, isComplimentary: requested.isComplimentary, unitPrice: centsToDecimal(unitPriceCents), menuAmount: centsToDecimal(menuAmountCents), components, options };
      });

      if (!hasConsistentPotSpiciness(snapshots.flatMap(snapshot => {
        if (snapshot.menu.kdsKind !== "POT") return [];
        const taste = snapshot.options.find(option => option.groupName === "매운맛" || /^\s*\d+\s*[.번)]/.test(option.optionName));
        return [{ potKey: snapshot.menu.kdsGroupKey?.trim() || "POT", optionName: taste?.optionName ?? null }];
      }))) throw new OrderValidationError("같은 냄비 메뉴의 매운맛을 동일하게 선택해 주세요.");

      const totalAmount = centsToDecimal(orderTotalCents);
      const [orderInsert] = await tx.insert(orders).values({
        sessionId,
        orderType: "POS",
        status: "ACCEPTED",
        subtotalAmount: totalAmount,
        discountAmount: "0.00",
        totalAmount,
        createdByStaffId: currentStaff?.staffId,
        acceptedByStaffId: currentStaff?.staffId,
        acceptedAt: currentStaff ? new Date() : null,
        note,
      });
      const orderId = Number(orderInsert.insertId);
      for (const snapshot of snapshots) {
        const [parent] = await tx.insert(orderItems).values({ orderId, menuId: snapshot.menu.menuId, itemName: snapshot.menu.posName, qty: snapshot.qty, unitPrice: snapshot.unitPrice, discountAmount: "0.00", totalAmount: snapshot.menuAmount, prepStationId: snapshot.menu.prepStationId, itemType: snapshot.isComplimentary ? "SERVICE" : "NORMAL", status: "ORDERED", printOnReceipt: 1 });
        const parentOrderItemId = Number(parent.insertId);
        if (snapshot.options.length) await tx.insert(orderItemOptions).values(snapshot.options.map(option => ({
          orderItemId: parentOrderItemId,
          modifierOptionId: option.modifierOptionId,
          optionName: option.optionName,
          qty: option.qty * snapshot.qty,
          unitPrice: snapshot.isComplimentary ? "0.00" : option.priceDelta,
          totalAmount: snapshot.isComplimentary ? "0.00" : centsToDecimal(decimalToCents(option.priceDelta) * BigInt(option.qty) * BigInt(snapshot.qty)),
        })));
        await syncRiceOrderItemStock(tx, parentOrderItemId, snapshot.menu.menuId, snapshot.qty, currentStaff?.staffId ?? null, true);
        for (const component of snapshot.components) {
          const [inserted] = await tx.insert(orderItems).values({ orderId, parentOrderItemId, menuId: component.componentMenuId, itemName: component.itemName, qty: Math.max(1, component.qty), actualComponentQty: component.qty, unitPrice: "0.00", discountAmount: "0.00", totalAmount: "0.00", prepStationId: component.prepStationId, itemType: "COMPONENT", status: "ORDERED", printOnReceipt: component.printOnReceipt });
          await syncRiceOrderItemStock(tx, Number(inserted.insertId), component.componentMenuId, component.qty, currentStaff?.staffId ?? null, true);
        }
      }
      await recordOrderPromotions(tx, sessionId, orderId,
        snapshots.filter(snapshot => !snapshot.isComplimentary).map(snapshot => snapshot.menu.menuId));
      return { orderId, duplicate: false };
    }, { isolationLevel: "read committed" });

    return Response.json({ success: true, ...result, message: "주문을 저장했습니다." });
  } catch (error) {
    if (error instanceof DailyOpeningRequiredError) return Response.json({ success: false, openingRequired: true, message: error.message }, { status: 428 });
    if (error instanceof OrderValidationError) return Response.json({ success: false, message: error.message }, { status: 409 });
    console.error("POS 주문 저장 오류:", error);
    return Response.json({ success: false, message: "주문 저장에 실패했습니다." }, { status: 500 });
  }
}

class OrderValidationError extends Error {}
