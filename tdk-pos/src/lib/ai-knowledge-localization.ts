import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiKnowledgeEntries, aiKnowledgeLocalizationEntries, aiKnowledgeLocalizationSources, auditLogs } from "@/db/schema";
import { MENU_TRANSLATION_LOCALES, type MenuTranslationLocale } from "@/lib/menu-localization-model";
import { isKnowledgeLocalizationField, knowledgeFieldSource, selectKnowledgeSource, translationSourceHash, translationState, parseKnowledgeLocalizationPatch, type KnowledgeLocalizationField, type KnowledgeLocalizationPatch } from "@/lib/ai-knowledge-localization-model";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export class KnowledgeLocalizationConflict extends Error {}
export class KnowledgeLocalizationInvalid extends Error {}
const validId = (id: number) => Number.isSafeInteger(id) && id > 0;
const validRevision = (revision: number) => Number.isSafeInteger(revision) && revision >= 0;

/** Caller holds the parent row lock (or has just inserted it). */
export async function saveKnowledgeSourcesInTransaction(tx: Tx, entryId: number, patch: KnowledgeLocalizationPatch, actorId: number) {
  for (const [fieldCode, item] of Object.entries(patch)) {
    if (!item) continue;
    const where = and(eq(aiKnowledgeLocalizationSources.entryId, entryId), eq(aiKnowledgeLocalizationSources.fieldCode, fieldCode));
    const [current] = await tx.select().from(aiKnowledgeLocalizationSources).where(where).for("update");
    if ((current?.revision ?? 0) !== item.revision) throw new KnowledgeLocalizationConflict("REVISION_CONFLICT");
    if ((current?.foreignKoreanText ?? null) === item.text) continue;
    const revision = item.revision + 1;
    if (!validRevision(revision)) throw new KnowledgeLocalizationInvalid("REVISION_OVERFLOW");
    await tx.insert(aiKnowledgeLocalizationSources).values({ entryId, fieldCode, foreignKoreanText: item.text, revision, updatedByStaffId: actorId, updatedAt: new Date() })
      .onDuplicateKeyUpdate({ set: { foreignKoreanText: item.text, revision, updatedByStaffId: actorId, updatedAt: new Date() } });
  }
}
export async function saveKnowledgeForeignSource(entryId:number, field:KnowledgeLocalizationField, text:unknown, revision:number, actorId:number) {
  if (!validId(entryId) || !validId(actorId) || !validRevision(revision)) throw new KnowledgeLocalizationInvalid("INVALID_INPUT");
  await db.transaction(async tx => {
    const [entry]=await tx.select().from(aiKnowledgeEntries).where(eq(aiKnowledgeEntries.entryId,entryId)).for("update");
    if (!entry || entry.purpose !== "STORE_INFO" || !isKnowledgeLocalizationField(entry.kind,field)) throw new KnowledgeLocalizationInvalid("INVALID_TARGET");
    const patch=parseKnowledgeLocalizationPatch({[field]:{text,revision}},entry.kind);
    if (!patch) throw new KnowledgeLocalizationInvalid("INVALID_INPUT");
    await saveKnowledgeSourcesInTransaction(tx,entryId,patch,actorId);
    await tx.insert(auditLogs).values({staffId:actorId,actionType:"AI_KNOWLEDGE_SOURCE_UPDATE",entityType:"AI_KNOWLEDGE",entityId:entryId,description:field});
  });
}

async function lockedSource(tx: Tx, entryId: number, field: KnowledgeLocalizationField) {
  const [entry] = await tx.select().from(aiKnowledgeEntries).where(eq(aiKnowledgeEntries.entryId, entryId)).for("update");
  if (!entry || entry.purpose !== "STORE_INFO" || !isKnowledgeLocalizationField(entry.kind, field)) throw new KnowledgeLocalizationInvalid("INVALID_TARGET");
  const [source] = await tx.select().from(aiKnowledgeLocalizationSources).where(and(eq(aiKnowledgeLocalizationSources.entryId, entryId), eq(aiKnowledgeLocalizationSources.fieldCode, field))).for("update");
  const selected = selectKnowledgeSource(source?.foreignKoreanText, knowledgeFieldSource(entry, field));
  let hashText = selected.text;
  if (hashText && entry.kind === "FAQ" && field === "content") {
    const [question] = await tx.select().from(aiKnowledgeLocalizationSources).where(and(eq(aiKnowledgeLocalizationSources.entryId, entryId), eq(aiKnowledgeLocalizationSources.fieldCode, "title"))).for("update");
    const questionSource = selectKnowledgeSource(question?.foreignKoreanText, entry.title);
    hashText = JSON.stringify({ question: questionSource.text, answer: selected.text });
  }
  return { entry, selected, hashText, sourceHash: translationSourceHash(hashText), sourceRevision: source?.revision ?? 0 };
}
function validateTarget(entryId: number, field: string, locale: string) {
  if (!validId(entryId) || typeof field !== "string" || !MENU_TRANSLATION_LOCALES.includes(locale as MenuTranslationLocale)) throw new KnowledgeLocalizationInvalid("INVALID_TARGET");
}
export async function readKnowledgeTranslation(entryId: number, field: KnowledgeLocalizationField, locale: MenuTranslationLocale) {
  validateTarget(entryId, field, locale);
  return db.transaction(async tx => {
    const { entry, selected, hashText, sourceHash, sourceRevision } = await lockedSource(tx, entryId, field);
    const [row] = await tx.select().from(aiKnowledgeLocalizationEntries).where(and(eq(aiKnowledgeLocalizationEntries.entryId, entryId), eq(aiKnowledgeLocalizationEntries.fieldCode, field), eq(aiKnowledgeLocalizationEntries.localeCode, locale))).for("update");
    return { enabled: Boolean(entry.enabled), source: selected.text, sourceKind: selected.kind, sourceHash, sourceRevision,
      translatedText: row?.translatedText ?? null, revision: row?.revision ?? 0, manuallyEdited: Boolean(row?.manuallyEdited),
      state: translationState(hashText, row?.translatedText, row?.sourceHash) };
  });
}
/** Only a trusted internal caller may write; the current source and revision are checked under lock. */
export async function saveKnowledgeTranslation(input: { entryId: number; field: KnowledgeLocalizationField; locale: MenuTranslationLocale; text: string; expectedSourceHash: string; expectedRevision: number; actorId: number; manuallyEdited: boolean }) {
  const { entryId, field, locale, text, expectedSourceHash, expectedRevision, actorId, manuallyEdited } = input;
  validateTarget(entryId, field, locale);
  if (!validId(actorId) || !validRevision(expectedRevision) || !Number.isSafeInteger(expectedRevision + 1) || typeof text !== "string" || !text.trim() || text.length > 10000 || new TextEncoder().encode(text).length > 60000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text) || !/^[a-f0-9]{64}$/.test(expectedSourceHash) || typeof manuallyEdited !== "boolean") throw new KnowledgeLocalizationInvalid("INVALID_INPUT");
  await db.transaction(async tx => {
    const { selected, sourceHash } = await lockedSource(tx, entryId, field);
    if (sourceHash !== expectedSourceHash) throw new KnowledgeLocalizationConflict("SOURCE_CHANGED");
    const where = and(eq(aiKnowledgeLocalizationEntries.entryId, entryId), eq(aiKnowledgeLocalizationEntries.fieldCode, field), eq(aiKnowledgeLocalizationEntries.localeCode, locale));
    const [existing] = await tx.select().from(aiKnowledgeLocalizationEntries).where(where).for("update");
    if ((existing?.revision ?? 0) !== expectedRevision) throw new KnowledgeLocalizationConflict("REVISION_CONFLICT");
    if (existing?.manuallyEdited && !manuallyEdited) throw new KnowledgeLocalizationConflict("MANUAL_TRANSLATION_PROTECTED");
    if (existing?.translatedText === text && existing.sourceHash === expectedSourceHash && Boolean(existing.manuallyEdited) === manuallyEdited) return;
    const revision = expectedRevision + 1;
    const values = { translatedText: text, sourceHash: expectedSourceHash, sourceKind: selected.kind, translationMethod: manuallyEdited ? "MANUAL" : "AUTOMATIC", manuallyEdited: Number(manuallyEdited), revision, updatedByStaffId: actorId, updatedAt: new Date() };
    await tx.insert(aiKnowledgeLocalizationEntries).values({ entryId, fieldCode: field, localeCode: locale, ...values }).onDuplicateKeyUpdate({ set: values });
    await tx.insert(auditLogs).values({ staffId: actorId, actionType: "AI_KNOWLEDGE_TRANSLATION_UPDATE", entityType: "AI_KNOWLEDGE", entityId: entryId, description: `${field}:${locale}` });
  });
  return readKnowledgeTranslation(entryId, field, locale);
}

export async function deleteKnowledgeTranslation(input: { entryId: number; field: KnowledgeLocalizationField; locale: MenuTranslationLocale; expectedRevision: number; actorId: number }) {
  const { entryId, field, locale, expectedRevision, actorId } = input;
  validateTarget(entryId, field, locale);
  if (!validId(actorId) || !validRevision(expectedRevision) || !Number.isSafeInteger(expectedRevision + 1)) throw new KnowledgeLocalizationInvalid("INVALID_INPUT");
  await db.transaction(async tx => {
    await lockedSource(tx, entryId, field);
    const where = and(eq(aiKnowledgeLocalizationEntries.entryId, entryId), eq(aiKnowledgeLocalizationEntries.fieldCode, field), eq(aiKnowledgeLocalizationEntries.localeCode, locale));
    const [existing] = await tx.select().from(aiKnowledgeLocalizationEntries).where(where).for("update");
    if (!existing || existing.revision !== expectedRevision) throw new KnowledgeLocalizationConflict("REVISION_CONFLICT");
    // Retain a revision tombstone so an old writer cannot recreate revision zero.
    await tx.update(aiKnowledgeLocalizationEntries).set({ translatedText: "", sourceHash: null, sourceKind: null, manuallyEdited: 0, revision: expectedRevision + 1, updatedByStaffId: actorId, updatedAt: new Date() }).where(where);
    await tx.insert(auditLogs).values({ staffId: actorId, actionType: "AI_KNOWLEDGE_TRANSLATION_DELETE", entityType: "AI_KNOWLEDGE", entityId: entryId, description: `${field}:${locale}` });
  });
}

/** Future AI callers must separately source live operational facts and ignore OFF records. */
export async function readEnabledKnowledgeForLanguage(entryId: number, field: KnowledgeLocalizationField, locale: MenuTranslationLocale | "ko") {
  if (locale === "ko") {
    if (!validId(entryId)) throw new KnowledgeLocalizationInvalid("INVALID_TARGET");
    const [entry] = await db.select().from(aiKnowledgeEntries).where(eq(aiKnowledgeEntries.entryId, entryId)).limit(1);
    if (!entry || entry.purpose !== "STORE_INFO" || !isKnowledgeLocalizationField(entry.kind, field)) throw new KnowledgeLocalizationInvalid("INVALID_TARGET");
    return entry.enabled ? knowledgeFieldSource(entry, field) : null;
  }
  const record = await readKnowledgeTranslation(entryId, field, locale);
  if (!record.enabled) return null;
  return record.state === "CURRENT" ? record.translatedText : record.source;
}
