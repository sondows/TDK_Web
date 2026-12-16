import "server-only";
import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { menuLocalizationEntries, menuModifierGroups, menus, modifierGroups, modifierOptions } from "@/db/schema";
import { isCustomerTranslationGroup, isCustomerTranslationOption } from "@/lib/menu-translation-targets";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Group = typeof modifierGroups.$inferSelect;
type Option = typeof modifierOptions.$inferSelect;
export type CommonOptionInput = { id: number | null; expectedHash: string | null; managementName: string; title: string; active: boolean;
  defaultIndex: number; cloneSource?: { id: number; expectedHash: string; optionIds: number[] }; options: Array<{ id: number | null; name: string; qrDescription: string; kitchenDescription: string }> };

export function commonOptionHash(group: Group, options: Option[]) {
  return createHash("sha256").update(JSON.stringify([group, options])).digest("hex");
}
export function parseCommonOptionInput(value: unknown): CommonOptionInput | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!(v.id === null || Number.isSafeInteger(v.id) && Number(v.id) > 0) ||
      !(v.expectedHash === null || typeof v.expectedHash === "string" && /^[a-f0-9]{64}$/.test(v.expectedHash)) ||
      typeof v.managementName !== "string" || !v.managementName.trim() || v.managementName.trim().length > 150 ||
      typeof v.title !== "string" || !v.title.trim() || v.title.trim().length > 150 || typeof v.active !== "boolean" ||
      !Number.isInteger(v.defaultIndex) || !Array.isArray(v.options) || v.options.length < 2 || v.options.length > 4 ||
      Number(v.defaultIndex) < 0 || Number(v.defaultIndex) >= v.options.length) return null;
  const options: CommonOptionInput["options"] = [];
  for (const item of v.options) {
    if (!item || typeof item !== "object") return null;
    const o = item as Record<string, unknown>;
    if (!(o.id === null || Number.isSafeInteger(o.id) && Number(o.id) > 0) ||
        typeof o.name !== "string" || !o.name.trim() || o.name.trim().length > 150 ||
        typeof o.qrDescription !== "string" || o.qrDescription.length > 300 ||
        typeof o.kitchenDescription !== "string" || o.kitchenDescription.length > 300 ||
        !isCustomerTranslationOption(v.title.trim(), o.name.trim())) return null;
    options.push({ id: o.id as number | null, name: o.name.trim(), qrDescription: o.qrDescription.trim(), kitchenDescription: o.kitchenDescription.trim() });
  }
  const ids = options.flatMap(option => option.id === null ? [] : [option.id]);
  if (new Set(ids).size !== ids.length || !isCustomerTranslationGroup(v.title.trim()) || (v.id === null && ids.length)) return null;
  let cloneSource: CommonOptionInput["cloneSource"];
  if (v.cloneSource !== undefined) {
    if (v.id !== null || !v.cloneSource || typeof v.cloneSource !== "object") return null;
    const source = v.cloneSource as Record<string, unknown>;
    if (!Number.isSafeInteger(source.id) || Number(source.id) <= 0 || typeof source.expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(source.expectedHash) ||
        !Array.isArray(source.optionIds) || source.optionIds.some(id => !Number.isSafeInteger(id) || id <= 0) || new Set(source.optionIds).size !== source.optionIds.length) return null;
    cloneSource = { id: Number(source.id), expectedHash: source.expectedHash, optionIds: source.optionIds as number[] };
  }
  return { id: v.id as number | null, expectedHash: v.expectedHash as string | null, managementName: v.managementName.trim(),
    title: v.title.trim(), active: v.active, defaultIndex: Number(v.defaultIndex), options, ...(cloneSource ? { cloneSource } : {}) };
}

export async function listCommonOptions() {
  const [groups, options, links] = await Promise.all([
    db.select().from(modifierGroups).orderBy(modifierGroups.modifierGroupId),
    db.select().from(modifierOptions).where(eq(modifierOptions.isActive, 1)).orderBy(modifierOptions.sortOrder, modifierOptions.modifierOptionId),
    db.select({ groupId: menuModifierGroups.modifierGroupId, menuId: menus.menuId, name: menus.posName, defaultId: menuModifierGroups.posChoiceDefaultOptionId })
      .from(menuModifierGroups).innerJoin(menus, eq(menus.menuId, menuModifierGroups.menuId)).orderBy(menus.posName, menus.menuId),
  ]);
  return groups.filter(group => !group.deletedAt && isCustomerTranslationGroup(group.posName)).map(group => {
    const choices = options.filter(option => option.modifierGroupId === group.modifierGroupId && isCustomerTranslationOption(group.posName, option.posName));
    const members = links.filter(link => link.groupId === group.modifierGroupId);
    const defaultId = group.defaultOptionId ?? (members.length && members.every(link => link.defaultId === members[0].defaultId) ? members[0].defaultId : null);
    return { id: group.modifierGroupId, managementName: group.managementName?.trim() || group.posName.trim() || "(이름 없는 옵션)", title: group.posName,
      active: Boolean(group.isActive), defaultIndex: Math.max(0, choices.findIndex(option => option.modifierOptionId === defaultId)),
      options: choices.map(option => ({ id: option.modifierOptionId, name: option.posName, qrDescription: option.qrDescription,
        kitchenDescription: option.kitchenDescription ?? "", priceDelta: option.priceDelta })),
      links: members.map(link => ({ menuId: link.menuId, name: link.name })), expectedHash: commonOptionHash(group, choices) };
  });
}

export async function saveCommonOption(tx: Tx, input: CommonOptionInput) {
  let groupId = input.id;
  let oldOptions: Option[] = [];
  let cloneOptions: Option[] = [];
  if (input.cloneSource) {
    const [source] = await tx.select().from(modifierGroups).where(eq(modifierGroups.modifierGroupId, input.cloneSource.id)).for("update");
    cloneOptions = await tx.select().from(modifierOptions).where(and(eq(modifierOptions.modifierGroupId, input.cloneSource.id), eq(modifierOptions.isActive, 1))).orderBy(modifierOptions.sortOrder, modifierOptions.modifierOptionId).for("update");
    if (!source || source.deletedAt || commonOptionHash(source, cloneOptions) !== input.cloneSource.expectedHash || JSON.stringify(cloneOptions.map(option => option.modifierOptionId)) !== JSON.stringify(input.cloneSource.optionIds)) throw new Error("복제할 옵션이 변경되었습니다. 다시 불러오세요.");
  }
  let links: Array<{menuId:number;defaultId:number|null}> = [];
  if (groupId !== null) {
    const before = await tx.select({ menuId: menuModifierGroups.menuId, defaultId: menuModifierGroups.posChoiceDefaultOptionId })
      .from(menuModifierGroups).where(eq(menuModifierGroups.modifierGroupId, groupId));
    const ids = before.map(row => row.menuId).sort((a,b) => a-b);
    if (ids.length) await tx.select({ id: menus.menuId }).from(menus).where(inArray(menus.menuId, ids)).orderBy(menus.menuId).for("update");
    const [group] = await tx.select().from(modifierGroups).where(eq(modifierGroups.modifierGroupId, groupId)).for("update");
    if (!group || group.deletedAt || !isCustomerTranslationGroup(group.posName)) throw new Error("옵션을 찾을 수 없습니다.");
    links = await tx.select({ menuId: menuModifierGroups.menuId, defaultId: menuModifierGroups.posChoiceDefaultOptionId })
      .from(menuModifierGroups).where(eq(menuModifierGroups.modifierGroupId, groupId)).for("update");
    if (JSON.stringify(links.map(row => row.menuId).sort((a,b)=>a-b)) !== JSON.stringify(ids)) throw new Error("연결 메뉴가 변경되었습니다. 다시 불러오세요.");
    oldOptions = await tx.select().from(modifierOptions).where(and(eq(modifierOptions.modifierGroupId, groupId), eq(modifierOptions.isActive, 1)))
      .orderBy(modifierOptions.sortOrder, modifierOptions.modifierOptionId).for("update");
    if (oldOptions.some(option => !isCustomerTranslationOption(group.posName, option.posName)) || commonOptionHash(group, oldOptions) !== input.expectedHash) throw new Error("옵션 정보가 변경되었습니다. 다시 불러오세요.");
    if (!input.active && links.length) throw new Error("연결된 메뉴가 있는 옵션은 사용 중지할 수 없습니다.");
    const keep = new Set(input.options.flatMap(option => option.id === null ? [] : [option.id]));
    if ([...keep].some(id => !oldOptions.some(option => option.modifierOptionId === id))) throw new Error("옵션 항목이 변경되었습니다. 다시 불러오세요.");
    if (links.some(link => link.defaultId !== null && !keep.has(link.defaultId))) throw new Error("메뉴에서 기본값으로 사용하는 항목은 삭제할 수 없습니다.");
    if (group.posName === "매운맛" && links.some(link => link.defaultId === null)) {
      const implicit = oldOptions.find(option => option.posName === "약간매운맛") ?? oldOptions[0];
      if (input.title !== group.posName || !implicit || !keep.has(implicit.modifierOptionId)) throw new Error("기존 메뉴의 기본값을 먼저 지정해 주세요.");
    }
    for (const option of oldOptions) if (!keep.has(option.modifierOptionId)) await tx.update(modifierOptions).set({ isActive: 0 }).where(eq(modifierOptions.modifierOptionId, option.modifierOptionId));
    await tx.update(modifierGroups).set({ managementName: input.managementName, posName: input.title, isActive: Number(input.active) }).where(eq(modifierGroups.modifierGroupId, groupId));
  } else {
    if (input.expectedHash !== null) throw new Error("옵션 정보를 확인해 주세요.");
    const [created] = await tx.insert(modifierGroups).values({ managementName: input.managementName, posName: input.title, isActive: Number(input.active), minSelect: 1, maxSelect: 1, isRequired: 1 });
    groupId = Number(created.insertId);
  }
  const optionIds: number[] = [];
  for (const [index, option] of input.options.entries()) {
    if (option.id !== null) {
      await tx.update(modifierOptions).set({ posName: option.name, qrDescription: option.qrDescription,
        kitchenDescription: option.kitchenDescription, sortOrder: (index + 1) * 10 }).where(and(eq(modifierOptions.modifierOptionId, option.id), eq(modifierOptions.modifierGroupId, groupId)));
      optionIds.push(option.id);
    } else {
      const [created] = await tx.insert(modifierOptions).values({ modifierGroupId: groupId, posName: option.name, qrDescription: option.qrDescription,
        kitchenDescription: option.kitchenDescription, sortOrder: (index + 1) * 10, isActive: 1, priceDelta: cloneOptions[index]?.priceDelta ?? "0.00" });
      optionIds.push(Number(created.insertId));
    }
  }
  await tx.update(modifierGroups).set({ defaultOptionId: optionIds[input.defaultIndex] }).where(eq(modifierGroups.modifierGroupId, groupId));
  if (input.cloneSource) {
    const copyTranslations = async (sourceId: number, destinationId: number, kind: "group" | "option") => {
      const rows = await tx.select().from(menuLocalizationEntries).where(eq(kind === "group" ? menuLocalizationEntries.modifierGroupId : menuLocalizationEntries.modifierOptionId, sourceId));
      for (const row of rows) await tx.insert(menuLocalizationEntries).values({ modifierGroupId: kind === "group" ? destinationId : null,
        modifierOptionId: kind === "option" ? destinationId : null, fieldCode: row.fieldCode, localeCode: row.localeCode,
        translatedText: row.translatedText, sourceHash: row.sourceHash, sourceKind: row.sourceKind, manuallyEdited: row.manuallyEdited, updatedByStaffId: row.updatedByStaffId });
    };
    await copyTranslations(input.cloneSource.id, groupId, "group");
    for (const [index, optionId] of optionIds.entries()) if (cloneOptions[index]) await copyTranslations(cloneOptions[index].modifierOptionId, optionId, "option");
  }
  return groupId;
}

export const LINKED_OPTION_DELETE_MESSAGE = "연결된 메뉴가 있습니다. 메뉴에서 옵션 연결을 해제한 후 삭제해 주세요.";
export async function deleteCommonOption(tx: Tx, id: number) {
  const [group] = await tx.select().from(modifierGroups).where(eq(modifierGroups.modifierGroupId, id)).for("update");
  if (!group || group.deletedAt || !isCustomerTranslationGroup(group.posName)) throw new Error("옵션을 찾을 수 없습니다.");
  const links = await tx.select({ menuId: menuModifierGroups.menuId }).from(menuModifierGroups)
    .where(eq(menuModifierGroups.modifierGroupId, id)).limit(1).for("update");
  if (links.length) throw new Error(LINKED_OPTION_DELETE_MESSAGE);
  await tx.update(modifierGroups).set({ isActive: 0, deletedAt: new Date() }).where(eq(modifierGroups.modifierGroupId, id));
}
