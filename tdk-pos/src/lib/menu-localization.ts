import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { menus, menuCategories, modifierGroups, modifierOptions, menuLocalizationEntries, menuLocalizationSources, qrMenuDescriptions, qrMenuOriginItems, qrMenuOriginTranslations } from "@/db/schema";
import { MENU_TRANSLATION_LOCALES, parseForeignKoreanPatch, selectMenuDescriptionSource, translationSourceHash, translationState, type MenuTranslationLocale } from "@/lib/menu-localization-model";
import { decodeQrOriginDocument } from "@/lib/qr-menu-description-model";
import { isMenuTranslationLengthAllowed, parseMenuTranslationImport } from "@/lib/menu-translation-text";

export class MenuLocalizationConflict extends Error {}

type LocalizationTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A missing optional column means the migration has not been applied yet. */
export async function readForeignShortSources(connection: typeof db | LocalizationTx = db) {
  try {
    const [rows] = await connection.execute(sql`SELECT menu_id, foreign_korean_short_description FROM menu_localization_sources`);
    return { available: true, rows: rows as unknown as Array<{menu_id: number; foreign_korean_short_description: string | null}> };
  } catch (error) {
    const e = error as {code?: string; cause?: {code?: string}};
    if (e.code === "ER_BAD_FIELD_ERROR" || e.cause?.code === "ER_BAD_FIELD_ERROR") return { available: false, rows: [] };
    throw error;
  }
}

/** Call only from an authorized administrative boundary; never expose this record in public QR responses. */
export async function getMenuLocalizationSource(menuId: number) {
  const [row] = await db.select({ menuId: menus.menuId, name: menus.posName,
    customerDescription: qrMenuDescriptions.detailDescription,
    customerShortDescription: qrMenuDescriptions.shortDescription,
    foreignKoreanDescription: menuLocalizationSources.foreignKoreanDescription,
    revision: menuLocalizationSources.revision })
    .from(menus)
    .leftJoin(qrMenuDescriptions, and(eq(qrMenuDescriptions.menuId, menus.menuId), eq(qrMenuDescriptions.localeCode, "ko")))
    .leftJoin(menuLocalizationSources, eq(menuLocalizationSources.menuId, menus.menuId))
    .where(eq(menus.menuId, menuId)).limit(1);
  if (!row) return null;
  const selected = selectMenuDescriptionSource(row.foreignKoreanDescription, row.customerDescription);
  return { ...row, hasForeignSource: selected.kind === "FOREIGN_KO", revision: row.revision ?? 0, selectedSource: selected, sourceHash: translationSourceHash(selected.text) };
}

/** The caller's transaction also protects the associated menu or description edit. */
export async function saveMenuLocalizationSourceInTransaction(tx: LocalizationTx, menuId: number, input: unknown, expectedRevision: number, staffId: number) {
  const value = parseForeignKoreanPatch(input);
  if (!Number.isSafeInteger(menuId) || menuId <= 0 || !Number.isSafeInteger(staffId) || staffId <= 0 ||
      !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error("INVALID_LOCALIZATION_INPUT");
  if (value === undefined) return;
  const [menu] = await tx.select({ menuId: menus.menuId }).from(menus).where(eq(menus.menuId, menuId)).limit(1).for("update");
  if (!menu) throw new Error("MENU_NOT_FOUND");
  const [existing] = await tx.select().from(menuLocalizationSources).where(eq(menuLocalizationSources.menuId, menuId)).limit(1).for("update");
  if ((existing?.revision ?? 0) !== expectedRevision) throw new MenuLocalizationConflict("REVISION_CONFLICT");
  if ((existing?.foreignKoreanDescription ?? null) === value) return expectedRevision;
  const revision = expectedRevision + 1;
  if (!Number.isSafeInteger(revision)) throw new Error("REVISION_OVERFLOW");
  await tx.insert(menuLocalizationSources).values({ menuId, foreignKoreanDescription: value, revision, updatedByStaffId: staffId, updatedAt: new Date() })
    .onDuplicateKeyUpdate({ set: { foreignKoreanDescription: value, revision, updatedByStaffId: staffId, updatedAt: new Date() } });
  return revision;
}

/** Undefined preserves the stored value; null or blank is an explicit clear. */
export async function saveMenuLocalizationSource(menuId: number, input: unknown, expectedRevision: number, staffId: number) {
  await db.transaction(tx => saveMenuLocalizationSourceInTransaction(tx, menuId, input, expectedRevision, staffId));
  return getMenuLocalizationSource(menuId);
}

export async function saveMenuForeignShortSource(menuId: number, input: unknown, expectedRevision: number, staffId: number) {
  const value = parseForeignKoreanPatch(input);
  if (value === undefined || !Number.isSafeInteger(menuId) || menuId <= 0 || !Number.isSafeInteger(staffId) || staffId <= 0 || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error("INVALID_LOCALIZATION_INPUT");
  await db.transaction(async tx => {
    const [menu] = await tx.select({id: menus.menuId}).from(menus).where(eq(menus.menuId, menuId)).limit(1).for("update");
    if (!menu) throw new Error("MENU_NOT_FOUND");
    const [existing] = await tx.select().from(menuLocalizationSources).where(eq(menuLocalizationSources.menuId, menuId)).limit(1).for("update");
    if ((existing?.revision ?? 0) !== expectedRevision) throw new MenuLocalizationConflict("REVISION_CONFLICT");
    const sources = await readForeignShortSources(tx);
    if (!sources.available) throw new Error("SHORT_SOURCE_MIGRATION_REQUIRED");
    if ((sources.rows.find(row => row.menu_id === menuId)?.foreign_korean_short_description ?? null) === value) return;
    const revision = expectedRevision + 1;
    if (!Number.isSafeInteger(revision)) throw new Error("REVISION_OVERFLOW");
    await tx.insert(menuLocalizationSources).values({menuId, revision, updatedByStaffId: staffId, updatedAt: new Date()}).onDuplicateKeyUpdate({set:{revision, updatedByStaffId:staffId, updatedAt:new Date()}});
    await tx.execute(sql`UPDATE menu_localization_sources SET foreign_korean_short_description = ${value} WHERE menu_id = ${menuId}`);
  });
}

/** Legacy entries have no source snapshot and must remain unverified. */
export async function readLegacyMenuTranslations(menuId: number) {
  if (!Number.isSafeInteger(menuId) || menuId <= 0) throw new Error("INVALID_LOCALIZATION_INPUT");
  const [rows] = await db.execute(sql`SELECT language_code, name, description FROM menu_translations WHERE menu_id = ${menuId}`);
  return rows;
}

export type TranslationTarget =
  | { kind: "MENU"; id: number; field: "name" | "detail" | "short" | "origin" }
  | { kind: "CATEGORY"; id: number; field: "name" }
  | { kind: "GROUP"; id: number; field: "name" }
  | { kind: "OPTION"; id: number; field: "name" | "description" }
  | { kind: "ORIGIN"; id: number; field: "ingredient" | "origin" };
async function lockTranslationSource(tx: LocalizationTx, target: TranslationTarget) {
  if (target.kind === "MENU") {
    const [menu] = await tx.select({ name: menus.posName }).from(menus).where(eq(menus.menuId, target.id)).limit(1).for("update");
    if (!menu) throw new Error("LOCALIZATION_TARGET_NOT_FOUND");
    if (target.field === "name") return { text: menu.name, kind: "FIELD_KO" as const };
    const [desc] = await tx.select().from(qrMenuDescriptions).where(and(eq(qrMenuDescriptions.menuId, target.id), eq(qrMenuDescriptions.localeCode, "ko"))).limit(1);
    if (target.field === "short") {
      const sources = await readForeignShortSources(tx);
      return selectMenuDescriptionSource(sources.rows.find(row => row.menu_id === target.id)?.foreign_korean_short_description, desc?.shortDescription);
    }
    if (target.field === "origin") {
      if (desc?.originDescription != null) return { text: desc.originDescription, kind: "FIELD_KO" as const };
      const origins = await tx.select({ ingredient: qrMenuOriginTranslations.ingredientName, origin: qrMenuOriginTranslations.originText })
        .from(qrMenuOriginItems).innerJoin(qrMenuOriginTranslations, and(eq(qrMenuOriginItems.originId, qrMenuOriginTranslations.originId), eq(qrMenuOriginTranslations.localeCode, "ko")))
        .where(eq(qrMenuOriginItems.menuId, target.id)).orderBy(qrMenuOriginItems.sortOrder, qrMenuOriginItems.originId);
      return { text: origins.map(row => `${row.ingredient}: ${row.origin}`).join("\n"), kind: "FIELD_KO" as const };
    }
    const [foreign] = await tx.select().from(menuLocalizationSources).where(eq(menuLocalizationSources.menuId, target.id)).limit(1);
    return selectMenuDescriptionSource(foreign?.foreignKoreanDescription, desc?.detailDescription);
  }
  if (target.kind === "CATEGORY") {
    const [row] = await tx.select({ text: menuCategories.posName }).from(menuCategories).where(eq(menuCategories.categoryId, target.id)).limit(1).for("update");
    if (!row) throw new Error("LOCALIZATION_TARGET_NOT_FOUND");
    return { text: row.text, kind: "FIELD_KO" as const };
  }
  if (target.kind === "GROUP") {
    const [row] = await tx.select({ text: modifierGroups.posName, deletedAt: modifierGroups.deletedAt }).from(modifierGroups).where(eq(modifierGroups.modifierGroupId, target.id)).limit(1).for("update");
    if (!row || row.deletedAt) throw new Error("LOCALIZATION_TARGET_NOT_FOUND");
    return { text: row.text, kind: "FIELD_KO" as const };
  }
  if (target.kind === "OPTION") {
    const [owner] = await tx.select({ groupId: modifierOptions.modifierGroupId }).from(modifierOptions).where(eq(modifierOptions.modifierOptionId, target.id)).limit(1);
    if (!owner) throw new Error("LOCALIZATION_TARGET_NOT_FOUND");
    const [group] = await tx.select({ deletedAt: modifierGroups.deletedAt }).from(modifierGroups).where(eq(modifierGroups.modifierGroupId, owner.groupId)).limit(1).for("update");
    if (!group || group.deletedAt) throw new Error("LOCALIZATION_TARGET_NOT_FOUND");
    const [row] = await tx.select({ name: modifierOptions.posName, description: modifierOptions.qrDescription }).from(modifierOptions).where(and(eq(modifierOptions.modifierOptionId, target.id), eq(modifierOptions.modifierGroupId, owner.groupId))).limit(1).for("update");
    if (!row) throw new Error("LOCALIZATION_TARGET_NOT_FOUND");
    return { text: target.field === "name" ? row.name : row.description, kind: "FIELD_KO" as const };
  }
  const [origin] = await tx.select({ originId: qrMenuOriginItems.originId }).from(qrMenuOriginItems).where(eq(qrMenuOriginItems.originId, target.id)).limit(1).for("update");
  if (!origin) throw new Error("LOCALIZATION_TARGET_NOT_FOUND");
  const [row] = await tx.select().from(qrMenuOriginTranslations).where(and(eq(qrMenuOriginTranslations.originId, target.id), eq(qrMenuOriginTranslations.localeCode, "ko"))).limit(1);
  return { text: target.field === "ingredient" ? row?.ingredientName : row?.originText, kind: "FIELD_KO" as const };
}

const targetFields = { MENU: ["name", "detail", "short", "origin"], CATEGORY: ["name"], GROUP: ["name"], OPTION: ["name", "description"], ORIGIN: ["ingredient", "origin"] } as const;
const ownerColumn = { MENU: menuLocalizationEntries.menuId, CATEGORY: menuLocalizationEntries.categoryId, GROUP: menuLocalizationEntries.modifierGroupId,
  OPTION: menuLocalizationEntries.modifierOptionId, ORIGIN: menuLocalizationEntries.originId };

async function legacyField(tx: LocalizationTx, target: TranslationTarget, locale: MenuTranslationLocale): Promise<string | null> {
  if (target.kind === "MENU" && target.field === "name") {
    const [rows] = await tx.execute(sql`SELECT name FROM menu_translations WHERE menu_id = ${target.id} AND language_code = ${locale} LIMIT 1`);
    return (rows as unknown as Array<{ name: string }>)[0]?.name || null;
  }
  if (target.kind === "MENU") {
    const [row] = await tx.select().from(qrMenuDescriptions).where(and(eq(qrMenuDescriptions.menuId, target.id), eq(qrMenuDescriptions.localeCode, locale))).limit(1);
    const description = (target.field === "short" ? row?.shortDescription : target.field === "detail" ? row?.detailDescription : row?.originDescription) || null;
    if (description || target.field !== "detail") return description;
    const [rows] = await tx.execute(sql`SELECT description FROM menu_translations WHERE menu_id = ${target.id} AND language_code = ${locale} LIMIT 1`);
    return (rows as unknown as Array<{ description: string | null }>)[0]?.description || null;
  }
  if (target.kind === "ORIGIN") {
    const [row] = await tx.select().from(qrMenuOriginTranslations).where(and(eq(qrMenuOriginTranslations.originId, target.id), eq(qrMenuOriginTranslations.localeCode, locale))).limit(1);
    return (target.field === "ingredient" ? row?.ingredientName : row?.originText) || null;
  }
  return null;
}

type LocalizedFieldWrite = { target: TranslationTarget; locale: MenuTranslationLocale; text: string; expectedSourceHash: string; staffId: number; manuallyEdited: boolean; allowManualOverwrite?: boolean; expectedText?: string | null };

function validateLocalizedField(input: LocalizedFieldWrite) {
  const { target, locale, text, expectedSourceHash, staffId, manuallyEdited } = input;
  const richOrigin = target?.kind === "MENU" && target.field === "origin";
  const displayText = typeof text === "string" && richOrigin ? decodeQrOriginDocument(text).text : text;
  if (!target || !Object.hasOwn(targetFields, target.kind) || !(targetFields[target.kind] as readonly string[]).includes(target.field) ||
      !Number.isSafeInteger(target.id) || target.id <= 0 || !MENU_TRANSLATION_LOCALES.includes(locale) || !Number.isSafeInteger(staffId) || staffId <= 0 ||
      typeof text !== "string" || typeof displayText !== "string" || !displayText.trim() || !isMenuTranslationLengthAllowed(text, displayText) ||
      typeof manuallyEdited !== "boolean" || !/^[a-f0-9]{64}$/.test(expectedSourceHash)) throw new Error("INVALID_LOCALIZATION_INPUT");
}

async function writeLocalizedField(tx: LocalizationTx, input: LocalizedFieldWrite, source: Awaited<ReturnType<typeof lockTranslationSource>>, skipCurrent = false) {
  const { target, locale, text, expectedSourceHash, staffId, manuallyEdited } = input;
  const hash = translationSourceHash(source.text);
  if (!hash || hash !== expectedSourceHash) throw new MenuLocalizationConflict("SOURCE_CHANGED");
  const owner = ownerColumn[target.kind];
  const where = and(eq(owner, target.id), eq(menuLocalizationEntries.fieldCode, target.field), eq(menuLocalizationEntries.localeCode, locale));
  const [existing] = await tx.select().from(menuLocalizationEntries).where(where).limit(1).for("update");
  // Retrying a confirmed import must not write already-current translations again.
  if (skipCurrent && existing?.translatedText === text && existing.sourceHash === hash) return;
  if (input.expectedText !== undefined) {
    const current = existing?.translatedText ?? await legacyField(tx, target, locale);
    if (current !== input.expectedText) throw new MenuLocalizationConflict("TRANSLATION_CHANGED");
  }
  if (existing?.manuallyEdited && !manuallyEdited && input.allowManualOverwrite !== true) throw new MenuLocalizationConflict("MANUAL_TRANSLATION_PROTECTED");
  if (!existing && !manuallyEdited && input.allowManualOverwrite !== true && await legacyField(tx, target, locale)) throw new MenuLocalizationConflict("LEGACY_TRANSLATION_PROTECTED");
  const owners = { menuId: target.kind === "MENU" ? target.id : null, categoryId: target.kind === "CATEGORY" ? target.id : null,
    modifierGroupId: target.kind === "GROUP" ? target.id : null, modifierOptionId: target.kind === "OPTION" ? target.id : null,
    originId: target.kind === "ORIGIN" ? target.id : null };
  const updatedAt = new Date();
  await tx.insert(menuLocalizationEntries).values({ ...owners, fieldCode: target.field, localeCode: locale, translatedText: text,
      sourceHash: hash, sourceKind: source.kind, manuallyEdited: manuallyEdited ? 1 : 0, updatedByStaffId: staffId, updatedAt })
    .onDuplicateKeyUpdate({ set: { translatedText: text, sourceHash: hash, sourceKind: source.kind,
      manuallyEdited: manuallyEdited ? 1 : 0, updatedByStaffId: staffId, updatedAt } });
}

/** Requires an authorized actor and a current source hash supplied by the caller. */
export async function saveLocalizedField(input: LocalizedFieldWrite) {
  validateLocalizedField(input);
  await db.transaction(async tx => {
    const source = await lockTranslationSource(tx, input.target);
    await writeLocalizedField(tx, input, source);
  });
}

/** Confirm several fields for one locale as a single all-or-nothing save. */
export async function saveLocalizedFields(inputs: LocalizedFieldWrite[]) {
  if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > 500) throw new Error("INVALID_LOCALIZATION_INPUT");
  const seen = new Set<string>();
  for (const input of inputs) {
    validateLocalizedField(input);
    const key = `${input.target.kind}:${input.target.id}:${input.target.field}:${input.locale}`;
    if (seen.has(key)) throw new Error("INVALID_LOCALIZATION_INPUT");
    seen.add(key);
  }
  const ordered = [...inputs].sort((a, b) => `${a.target.kind}:${String(a.target.id).padStart(12, "0")}:${a.target.field}`.localeCompare(`${b.target.kind}:${String(b.target.id).padStart(12, "0")}:${b.target.field}`));
  await db.transaction(async tx => {
    for (const input of ordered) {
      const source = await lockTranslationSource(tx, input.target);
      await writeLocalizedField(tx, input, source);
    }
  });
}

/** Import one menu field in the fixed locale order. Every write uses the same source lock and transaction. */
export async function saveMenuLocalizedFields(target: Extract<TranslationTarget, { kind: "MENU" }>, translations: unknown, staffId: number) {
  if (target.kind !== "MENU" || !Array.isArray(translations) || translations.length !== MENU_TRANSLATION_LOCALES.length) throw new Error("INVALID_LOCALIZATION_INPUT");
  const edits = MENU_TRANSLATION_LOCALES.map((locale, index): LocalizedFieldWrite => {
    const edit = translations[index];
    if (!edit || edit.locale !== locale || typeof edit.sourceHash !== "string" || !(edit.expectedText === null || typeof edit.expectedText === "string")) throw new Error("INVALID_LOCALIZATION_INPUT");
    const input = { target, locale, text: edit.text, expectedSourceHash: edit.sourceHash, expectedText: edit.expectedText, staffId, manuallyEdited: true };
    validateLocalizedField(input);
    return input;
  });
  const visible = edits.map(edit => target.field === "origin" ? decodeQrOriginDocument(edit.text).text : edit.text);
  if (parseMenuTranslationImport(visible.join("\n\n"), target.field === "name", { rejectDefaultLabels: true }).status !== "ok") throw new Error("INVALID_LOCALIZATION_INPUT");
  await db.transaction(async tx => {
    const source = await lockTranslationSource(tx, target);
    for (const edit of edits) await writeLocalizedField(tx, edit, source, true);
  });
}

function validateReadTarget(target: TranslationTarget, locale: MenuTranslationLocale) {
  if (!target || !Object.hasOwn(targetFields, target.kind) || !(targetFields[target.kind] as readonly string[]).includes(target.field) ||
      !Number.isSafeInteger(target.id) || target.id <= 0 || !MENU_TRANSLATION_LOCALES.includes(locale)) throw new Error("INVALID_LOCALIZATION_INPUT");
}

async function readLocalizedFieldInTransaction(tx: LocalizationTx, target: TranslationTarget, locale: MenuTranslationLocale, source: Awaited<ReturnType<typeof lockTranslationSource>>) {
  const where = and(eq(ownerColumn[target.kind], target.id), eq(menuLocalizationEntries.fieldCode, target.field), eq(menuLocalizationEntries.localeCode, locale));
  const [entry] = await tx.select().from(menuLocalizationEntries).where(where).limit(1);
  const legacy = entry?.translatedText ? null : await legacyField(tx, target, locale);
  const translatedText = entry?.translatedText ?? legacy;
  const fromLegacy = Boolean(legacy);
  const savedHash = fromLegacy ? null : entry?.sourceHash ?? null;
  return { target, locale, sourceText: source.text, translatedText, translationExists: Boolean(translatedText?.trim()), sourceHash: translationSourceHash(source.text), sourceKind: source.kind,
    state: translationState(source.text, translatedText, savedHash), manuallyEdited: Boolean(entry?.manuallyEdited), fromLegacy };
}

/** New records win; old records are returned as unverified without inventing a source hash. */
export async function readLocalizedField(target: TranslationTarget, locale: MenuTranslationLocale) {
  validateReadTarget(target, locale);
  return db.transaction(async tx => readLocalizedFieldInTransaction(tx, target, locale, await lockTranslationSource(tx, target)));
}

/** A menu field read must see all four languages on the same side of an atomic import. */
export async function readMenuLocalizedFields(target: Extract<TranslationTarget, { kind: "MENU" }>) {
  validateReadTarget(target, MENU_TRANSLATION_LOCALES[0]);
  return db.transaction(async tx => {
    const source = await lockTranslationSource(tx, target);
    const rows = [];
    for (const locale of MENU_TRANSLATION_LOCALES) rows.push(await readLocalizedFieldInTransaction(tx, target, locale, source));
    return rows;
  });
}
