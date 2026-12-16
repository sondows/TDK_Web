import "server-only";
import { and, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";
import { menuModifierGroups, menus, modifierGroups, modifierOptions } from "@/db/schema";
import { isQrMenuAddonGroupForMenu } from "@/lib/qr-menu-addon-model";
import type { QrCatalog } from "@/lib/qr-menu-cart";
import type { ValidatedQrWaitLine } from "@/lib/qr-wait-order-data";
import type { OrderOptionSnapshot } from "@/lib/order-option-snapshot";
import { qrOptionRevisions } from "@/lib/qr-option-revision";

type Tx = Parameters<Parameters<typeof import("@/db").db.transaction>[0]>[0];
export class QrOptionChanged extends Error {}

/** Lock and verify the selected values before persisting any order. Never trust submitted names. */
export async function captureQrOrderOptions(tx: Tx, lines: ValidatedQrWaitLine[], catalog: QrCatalog) {
  const addonMenu = alias(menus, "snapshot_addon_menu");
  const captured = new Map<string, OrderOptionSnapshot>();
  const revisions = await qrOptionRevisions(tx, lines.map(entry => entry.line.menuId), true);
  for (const entry of lines) {
    const menu = catalog.menus.find(row => row.menuId === entry.line.menuId);
    if (!menu || !entry.line.optionRevision || entry.line.optionRevision !== menu.optionRevision || entry.line.optionRevision !== revisions.get(entry.line.menuId)) throw new QrOptionChanged();
    for (const selected of entry.optionSnapshots) {
      const key = `${entry.line.menuId}:${selected.modifierOptionId}`;
      if (captured.has(key)) continue;
      const expectedGroup = menu.groups.find(group => group.options.some(option => option.modifierOptionId === selected.modifierOptionId));
      const expectedOption = expectedGroup?.options.find(option => option.modifierOptionId === selected.modifierOptionId);
      if (!expectedGroup || !expectedOption) throw new QrOptionChanged();
      const [row] = await tx.select({ groupId: modifierGroups.modifierGroupId, groupName: modifierGroups.posName,
        minSelect: modifierGroups.minSelect, maxSelect: modifierGroups.maxSelect, required: modifierGroups.isRequired,
        optionId: modifierOptions.modifierOptionId, optionName: modifierOptions.posName, qrDescription: modifierOptions.qrDescription,
        kitchenDescription: modifierOptions.kitchenDescription, price: modifierOptions.priceDelta, linkedMenuId: modifierOptions.linkedMenuId,
        addonName: addonMenu.posName, addonPrice: addonMenu.price })
        .from(menuModifierGroups)
        .innerJoin(modifierGroups, and(eq(modifierGroups.modifierGroupId, menuModifierGroups.modifierGroupId), eq(modifierGroups.isActive, 1)))
        .innerJoin(modifierOptions, and(eq(modifierOptions.modifierGroupId, modifierGroups.modifierGroupId), eq(modifierOptions.isActive, 1)))
        .leftJoin(addonMenu, and(eq(addonMenu.menuId, modifierOptions.linkedMenuId), eq(addonMenu.isActive, 1)))
        .where(and(eq(menuModifierGroups.menuId, entry.line.menuId), eq(modifierOptions.modifierOptionId, selected.modifierOptionId)))
        .for("update").limit(1);
      const isAddon = row && isQrMenuAddonGroupForMenu(row.groupName, entry.line.menuId);
      const name = isAddon ? row.addonName : row?.optionName;
      const price = isAddon ? row.addonPrice : row?.price;
      if (!row || !name || price === null || price === undefined || row.groupId !== expectedGroup.modifierGroupId ||
          (isAddon ? "MENU_ADDON" : "OPTION") !== expectedGroup.source || (!isAddon && row.groupName !== expectedGroup.name) ||
          row.minSelect !== expectedGroup.minSelect || (isAddon ? Math.min(row.maxSelect, 4) : row.maxSelect) !== expectedGroup.maxSelect ||
          Boolean(row.required) !== expectedGroup.isRequired || name !== expectedOption.optionName ||
          row.qrDescription !== (expectedOption.qrDescription ?? "") || price !== expectedOption.priceDelta ||
          (isAddon && !row.linkedMenuId)) throw new QrOptionChanged();
      captured.set(key, { version: 1, modifierGroupId: row.groupId, modifierOptionId: row.optionId,
        groupName: expectedGroup.name, minSelect: expectedGroup.minSelect, maxSelect: expectedGroup.maxSelect,
        isRequired: expectedGroup.isRequired, optionName: name, qrDescription: row.qrDescription,
        kitchenDescription: row.kitchenDescription ?? "", priceDelta: price,
        source: isAddon ? "MENU_ADDON" : "OPTION", linkedMenuId: isAddon ? row.linkedMenuId : null });
    }
  }
  return captured;
}
