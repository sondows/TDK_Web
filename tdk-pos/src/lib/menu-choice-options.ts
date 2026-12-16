import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { menuModifierGroups, modifierGroups, modifierOptions } from "@/db/schema";
import { isCustomerTranslationGroup, isCustomerTranslationOption } from "@/lib/menu-translation-targets";

export type MenuChoiceConfig = { enabled: boolean; title: string; buttons: string[]; qrDescriptions: string[]; defaultIndex: number; groupId?: number; optionIds?: number[] };
type MenuTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function parseMenuChoiceConfig(value: unknown): MenuChoiceConfig | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (typeof input.enabled !== "boolean") return null;
  if (!input.enabled) return { enabled: false, title: "", buttons: [], qrDescriptions: [], defaultIndex: 0 };
  if (typeof input.title !== "string" || !Array.isArray(input.buttons) || !Number.isInteger(input.defaultIndex)) return null;
  const title = input.title.trim();
  const buttons = input.buttons.map(button => typeof button === "string" ? button.trim() : "");
  const rawQrDescriptions = input.qrDescriptions === undefined ? [] : input.qrDescriptions;
  if (!Array.isArray(rawQrDescriptions)) return null;
  const qrDescriptions = buttons.map((_, index) => {
    const description = rawQrDescriptions[index];
    return typeof description === "string" ? description.trim() : "";
  });
  const defaultIndex = Number(input.defaultIndex);
  if (title.length > 150 || buttons.length < 2 || buttons.length > 4 || buttons.some(button => !button || button.length > 150) || qrDescriptions.some(description => description.length > 300) || defaultIndex < 0 || defaultIndex >= buttons.length) return null;
  if (input.groupId !== undefined) {
    if (!Number.isSafeInteger(input.groupId) || Number(input.groupId) <= 0 || !Array.isArray(input.optionIds) || input.optionIds.length !== buttons.length ||
        input.optionIds.some(id => !Number.isSafeInteger(id) || id <= 0) || new Set(input.optionIds).size !== input.optionIds.length) return null;
    return { enabled: true, title, buttons, qrDescriptions, defaultIndex, groupId: Number(input.groupId), optionIds: input.optionIds as number[] };
  }
  return { enabled: true, title, buttons, qrDescriptions, defaultIndex };
}

export async function loadMenuChoiceConfigs() {
  const rows = await db.select({ menuId: menuModifierGroups.menuId, groupId: modifierGroups.modifierGroupId, title: modifierGroups.posName, defaultOptionId: menuModifierGroups.posChoiceDefaultOptionId, optionId: modifierOptions.modifierOptionId, optionName: modifierOptions.posName, qrDescription: modifierOptions.qrDescription, optionSortOrder: modifierOptions.sortOrder })
    .from(menuModifierGroups)
    .innerJoin(modifierGroups, eq(modifierGroups.modifierGroupId, menuModifierGroups.modifierGroupId))
    .innerJoin(modifierOptions, and(eq(modifierOptions.modifierGroupId, modifierGroups.modifierGroupId), eq(modifierOptions.isActive, 1)))
    .orderBy(menuModifierGroups.menuId, menuModifierGroups.sortOrder, modifierOptions.sortOrder, modifierOptions.modifierOptionId);
  const result = new Map<number, MenuChoiceConfig>();
  for (const row of rows) {
    if (row.defaultOptionId === null && row.title !== "매운맛") continue;
    const groupRows = rows.filter(item => item.menuId === row.menuId && item.groupId === row.groupId);
    if (result.has(row.menuId) || !groupRows.length) continue;
    const buttons = groupRows.map(item => item.optionName);
    const qrDescriptions = groupRows.map(item => item.qrDescription ?? "");
    const defaultIndex = Math.max(0, groupRows.findIndex(item => item.optionId === row.defaultOptionId || (row.defaultOptionId === null && item.optionName === "약간매운맛")));
    result.set(row.menuId, { enabled: true, title: row.title, buttons, qrDescriptions, defaultIndex, groupId: row.groupId, optionIds: groupRows.map(item => item.optionId) });
  }
  return result;
}

export async function saveMenuChoiceConfig(tx: MenuTransaction, menuId: number, config: MenuChoiceConfig) {
  const links = await tx.select({ groupId: menuModifierGroups.modifierGroupId, defaultOptionId: menuModifierGroups.posChoiceDefaultOptionId, groupName: modifierGroups.posName })
    .from(menuModifierGroups).innerJoin(modifierGroups, eq(modifierGroups.modifierGroupId, menuModifierGroups.modifierGroupId))
    .where(eq(menuModifierGroups.menuId, menuId)).for("update");
  const existing = links.find(link => link.defaultOptionId !== null) ?? links.find(link => link.groupName === "매운맛");
  if (!config.enabled) {
    if (existing) await tx.delete(menuModifierGroups).where(and(eq(menuModifierGroups.menuId, menuId), eq(menuModifierGroups.modifierGroupId, existing.groupId)));
    return;
  }
  if (config.groupId !== undefined && config.optionIds) {
    const [group] = await tx.select({ id: modifierGroups.modifierGroupId, active: modifierGroups.isActive, deletedAt: modifierGroups.deletedAt, name: modifierGroups.posName }).from(modifierGroups)
      .where(eq(modifierGroups.modifierGroupId, config.groupId)).for("update");
    const choices = await tx.select({ id: modifierOptions.modifierOptionId, name: modifierOptions.posName, description: modifierOptions.qrDescription }).from(modifierOptions)
      .where(and(eq(modifierOptions.modifierGroupId, config.groupId), eq(modifierOptions.isActive, 1)))
      .orderBy(modifierOptions.sortOrder, modifierOptions.modifierOptionId).for("update");
    if (!group || group.active !== 1 || group.deletedAt || !isCustomerTranslationGroup(group.name) || choices.length < 2 || choices.length > 4 ||
        group.name !== config.title || choices.some((choice,index) => !isCustomerTranslationOption(group.name,choice.name) || choice.name !== config.buttons[index] || choice.description !== (config.qrDescriptions[index] ?? "")) ||
        JSON.stringify(choices.map(choice => choice.id)) !== JSON.stringify(config.optionIds)) throw new Error("옵션 구성이 변경되었습니다. 다시 선택해 주세요.");
    const defaultId = choices[config.defaultIndex]?.id;
    if (!defaultId) throw new Error("기본 선택값을 확인해 주세요.");
    const current = links.find(link => link.groupId === config.groupId);
    if (existing && existing.groupId !== config.groupId) await tx.delete(menuModifierGroups)
      .where(and(eq(menuModifierGroups.menuId, menuId), eq(menuModifierGroups.modifierGroupId, existing.groupId)));
    if (current) {
      const legacyDefault = current.defaultOptionId === null && current.groupName === "매운맛"
        ? (choices.find(choice => choice.name === "약간매운맛")?.id ?? choices[0].id) : null;
      if (current.defaultOptionId !== defaultId && legacyDefault !== defaultId) await tx.update(menuModifierGroups).set({ posChoiceDefaultOptionId: defaultId })
        .where(and(eq(menuModifierGroups.menuId, menuId), eq(menuModifierGroups.modifierGroupId, config.groupId)));
    } else await tx.insert(menuModifierGroups).values({ menuId, modifierGroupId: config.groupId, sortOrder: 0, posChoiceDefaultOptionId: defaultId });
    return;
  }
  // Legacy groups can be shared by multiple menus. Give this menu its own group.
  const managedGroupId = existing?.defaultOptionId !== null ? existing?.groupId : undefined;
  if (managedGroupId !== undefined) {
    const linkedMenus = await tx.select({ menuId: menuModifierGroups.menuId }).from(menuModifierGroups)
      .where(eq(menuModifierGroups.modifierGroupId, managedGroupId)).for("update");
    const [group] = await tx.select({ name: modifierGroups.posName, managementName: modifierGroups.managementName }).from(modifierGroups)
      .where(eq(modifierGroups.modifierGroupId, managedGroupId)).for("update");
    if (linkedMenus.length > 1 || group?.managementName !== null) {
      const options = await tx.select({ id: modifierOptions.modifierOptionId, name: modifierOptions.posName, description: modifierOptions.qrDescription })
        .from(modifierOptions).where(and(eq(modifierOptions.modifierGroupId, managedGroupId), eq(modifierOptions.isActive, 1)))
        .orderBy(modifierOptions.sortOrder, modifierOptions.modifierOptionId).for("update");
      const unchanged = group?.name === config.title && options.length === config.buttons.length &&
        options.every((option, index) => option.name === config.buttons[index] && option.description === (config.qrDescriptions[index] ?? ""));
      if (!unchanged || !options[config.defaultIndex]) throw new Error("공유 중인 옵션은 메뉴에서 수정할 수 없습니다. 공통 옵션 관리에서 변경해 주세요.");
      await tx.update(menuModifierGroups).set({ posChoiceDefaultOptionId: options[config.defaultIndex].id })
        .where(and(eq(menuModifierGroups.menuId, menuId), eq(menuModifierGroups.modifierGroupId, managedGroupId)));
      return;
    }
  }
  let groupId = managedGroupId;
  if (groupId === undefined) {
    const inserted = await tx.insert(modifierGroups).values({ posName: config.title, minSelect: 1, maxSelect: 1, isRequired: 1, isActive: 1, sortOrder: 0 });
    groupId = Number(inserted[0].insertId);
  } else {
    await tx.update(modifierGroups).set({ posName: config.title }).where(eq(modifierGroups.modifierGroupId, groupId));
  }
  const oldOptions = managedGroupId === undefined ? [] : await tx.select({ optionId: modifierOptions.modifierOptionId }).from(modifierOptions)
    .where(and(eq(modifierOptions.modifierGroupId, groupId), eq(modifierOptions.isActive, 1)))
    .orderBy(modifierOptions.sortOrder, modifierOptions.modifierOptionId).for("update");
  const optionIds: number[] = [];
  for (const [index, label] of config.buttons.entries()) {
    const existingOption = oldOptions[index];
    if (existingOption) {
      await tx.update(modifierOptions).set({ posName: label, qrDescription: config.qrDescriptions[index] ?? "", sortOrder: (index + 1) * 10 }).where(eq(modifierOptions.modifierOptionId, existingOption.optionId));
      optionIds.push(existingOption.optionId);
    } else {
      const inserted = await tx.insert(modifierOptions).values({ modifierGroupId: groupId, posName: label, qrDescription: config.qrDescriptions[index] ?? "", priceDelta: "0.00", sortOrder: (index + 1) * 10, isActive: 1 });
      optionIds.push(Number(inserted[0].insertId));
    }
  }
  for (const old of oldOptions.slice(config.buttons.length)) await tx.update(modifierOptions).set({ isActive: 0 }).where(eq(modifierOptions.modifierOptionId, old.optionId));
  if (existing && existing.groupId !== groupId) await tx.delete(menuModifierGroups).where(and(eq(menuModifierGroups.menuId, menuId), eq(menuModifierGroups.modifierGroupId, existing.groupId)));
  if (managedGroupId === undefined) await tx.insert(menuModifierGroups).values({ menuId, modifierGroupId: groupId, sortOrder: 0, posChoiceDefaultOptionId: optionIds[config.defaultIndex] });
  else await tx.update(menuModifierGroups).set({ posChoiceDefaultOptionId: optionIds[config.defaultIndex] }).where(and(eq(menuModifierGroups.menuId, menuId), eq(menuModifierGroups.modifierGroupId, groupId)));
}
