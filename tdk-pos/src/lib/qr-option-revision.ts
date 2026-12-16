import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";
import { db } from "@/db";
import { menuModifierGroups, menus, modifierGroups, modifierOptions } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const globalKey = globalThis as typeof globalThis & { __qrOptionRevisionKey?: Buffer };
let key: Buffer | undefined;
function qrOptionRevisionKey() {
  if (key) return key;
  const ingressSecret = process.env.KDS_PROXY_SHARED_SECRET;
  if (process.env.NODE_ENV === "production" && !ingressSecret) throw new Error("QR_OPTION_REVISION_SECRET_MISSING");
  key = ingressSecret ? createHmac("sha256", ingressSecret).update("tdkon:qr-option-revision:v1").digest()
    : (globalKey.__qrOptionRevisionKey ??= randomBytes(32));
  return key;
}

/** HMAC prevents the public revision from revealing kitchen instructions. */
export async function qrOptionRevisions(connection: typeof db | Tx, menuIds: number[], lock = false) {
  const ids = [...new Set(menuIds)].sort((a,b) => a-b);
  if (!ids.length) return new Map<number, string>();
  if (lock) await (connection as Tx).select({ id: menus.menuId }).from(menus).where(inArray(menus.menuId, ids)).orderBy(menus.menuId).for("update");
  const addon = alias(menus, "qr_revision_addon");
  const query = connection.select({ menuId: menuModifierGroups.menuId, groupId: modifierGroups.modifierGroupId,
    linkOrder: menuModifierGroups.sortOrder, defaultId: menuModifierGroups.posChoiceDefaultOptionId,
    groupName: modifierGroups.posName, min: modifierGroups.minSelect, max: modifierGroups.maxSelect,
    required: modifierGroups.isRequired, groupActive: modifierGroups.isActive, groupOrder: modifierGroups.sortOrder,
    optionId: modifierOptions.modifierOptionId, optionName: modifierOptions.posName, qrDescription: modifierOptions.qrDescription,
    kitchenDescription: modifierOptions.kitchenDescription, price: modifierOptions.priceDelta, optionActive: modifierOptions.isActive,
    optionOrder: modifierOptions.sortOrder, linkedMenuId: modifierOptions.linkedMenuId,
    addonName: addon.posName, addonPrice: addon.price, addonActive: addon.isActive })
    .from(menuModifierGroups).innerJoin(modifierGroups, eq(modifierGroups.modifierGroupId, menuModifierGroups.modifierGroupId))
    .leftJoin(modifierOptions, eq(modifierOptions.modifierGroupId, modifierGroups.modifierGroupId))
    .leftJoin(addon, eq(addon.menuId, modifierOptions.linkedMenuId))
    .where(inArray(menuModifierGroups.menuId, ids)).orderBy(menuModifierGroups.menuId, modifierGroups.modifierGroupId, modifierOptions.modifierOptionId);
  const rows = await (lock ? query.for("update") : query);
  const revisionKey = qrOptionRevisionKey();
  return new Map(ids.map(id => [id, createHmac("sha256", revisionKey).update(JSON.stringify([id, rows.filter(row => row.menuId === id)])).digest("hex")]));
}
