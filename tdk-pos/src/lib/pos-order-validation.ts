import { and, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";
import { db } from "@/db";
import { menuComponents, menuModifierGroups, menus, modifierGroups, modifierOptions } from "@/db/schema";
import { isQrMenuAddonGroupName } from "@/lib/qr-menu-addon-model";
import { hasConsistentPotSpiciness } from "@/lib/pos-pot-spiciness";

export class OrderValidationError extends Error {}
import { centsToDecimal, decimalToCents, type RequestedItem } from "@/lib/pos-order-input";
export { centsToDecimal, decimalToCents, parseRequestedItems } from "@/lib/pos-order-input";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function validatePosOrderItems(tx: Tx, requestedItems: RequestedItem[]) {
      const menuIds = [...new Set(requestedItems.map(item => item.menuId))];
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

      return { snapshots, totalAmount: centsToDecimal(orderTotalCents) };
}
