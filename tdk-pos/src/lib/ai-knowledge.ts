import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiKnowledgeEntries, aiKnowledgeLocalizationSources, auditLogs, menuCategories, menus } from "@/db/schema";
import { parseKnowledgeInput } from "@/lib/ai-knowledge-model";
import { getStoreInfo } from "@/lib/store-info";
import { getQrBusinessHoursSettings } from "@/lib/qr-title-settings";
import { parseKnowledgeLocalizationPatch } from "@/lib/ai-knowledge-localization-model";
import { KnowledgeLocalizationConflict, saveKnowledgeSourcesInTransaction } from "@/lib/ai-knowledge-localization";

export class KnowledgeValidationError extends Error {}
export class KnowledgeConflict extends Error {}
export class KnowledgeNotFound extends Error {}

export async function listKnowledgeForAdmin() {
  const [entries, menuOptions, store, hours] = await Promise.all([
    db.select().from(aiKnowledgeEntries).where(eq(aiKnowledgeEntries.purpose, "STORE_INFO")).orderBy(aiKnowledgeEntries.kind, aiKnowledgeEntries.sortOrder, aiKnowledgeEntries.entryId),
    db.select({ menuId: menus.menuId, name: menus.posName, price: menus.price, categoryId: menus.categoryId, categoryName: menuCategories.posName,
      isActive: menus.isActive, isQrVisible: menus.isQrVisible }).from(menus).leftJoin(menuCategories, eq(menus.categoryId, menuCategories.categoryId)).orderBy(menus.sortOrder, menus.menuId),
    getStoreInfo(), getQrBusinessHoursSettings(),
  ]);
  let localizationAvailable = true;
  const sources = await db.select().from(aiKnowledgeLocalizationSources).catch(() => { localizationAvailable = false; return []; });
  return { entries: entries.map(entry => ({ ...entry, foodDetails: entry.foodDetails ? JSON.parse(entry.foodDetails) : null,
    localizationSources: Object.fromEntries(sources.filter(source => source.entryId === entry.entryId).map(source => [source.fieldCode, { text: source.foreignKoreanText, revision: source.revision }])) })),
    localizationAvailable, menuOptions, store: { name: store.storeName, phone: store.phone, address: store.address }, hours };
}

export async function saveKnowledge(value: unknown, id: unknown, revision: unknown, actorId: number, localizationSources?: unknown) {
  const input = parseKnowledgeInput(value);
  const create = id === null;
  if (!input || !Number.isSafeInteger(actorId) || actorId <= 0 ||
      (!create && (!Number.isSafeInteger(id) || Number(id) <= 0 || !Number.isSafeInteger(revision) || Number(revision) < 0)) ||
      (create && revision !== null)) throw new KnowledgeValidationError("입력값을 확인해 주세요.");
  let patch;
  try { patch = parseKnowledgeLocalizationPatch(localizationSources, input.kind); }
  catch { throw new KnowledgeValidationError("번역용 원문을 확인해 주세요."); }
  try { return await db.transaction(async tx => {
    if (input.menuId !== null) {
      const [menu] = await tx.select({ id: menus.menuId }).from(menus).where(eq(menus.menuId, input.menuId)).for("update");
      if (!menu) throw new KnowledgeValidationError("연결할 메뉴를 확인해 주세요.");
    }
    if (input.kind === "FOOD" && input.menuId !== null) {
      const duplicate = await tx.select({ id: aiKnowledgeEntries.entryId }).from(aiKnowledgeEntries)
        .where(and(eq(aiKnowledgeEntries.kind, "FOOD"), eq(aiKnowledgeEntries.menuId, input.menuId))).for("update");
      if (duplicate.some(row => create || row.id !== id)) throw new KnowledgeConflict("이 메뉴의 음식 안내가 이미 있습니다.");
    }
    const values = { kind: input.kind, category: input.category, menuId: input.menuId, title: input.title, content: input.content,
      foodDetails: input.foodDetails ? JSON.stringify(input.foodDetails) : null, enabled: input.enabled ? 1 : 0, sortOrder: input.sortOrder };
    let entryId: number;
    if (create) {
      const [inserted] = await tx.insert(aiKnowledgeEntries).values({ ...values, createdByStaffId: actorId, updatedByStaffId: actorId }).$returningId();
      entryId = inserted.entryId;
    } else {
      const [current] = await tx.select().from(aiKnowledgeEntries).where(eq(aiKnowledgeEntries.entryId, Number(id))).for("update");
      if (!current) throw new KnowledgeNotFound("등록된 안내가 없습니다.");
      if (current.purpose !== "STORE_INFO") throw new KnowledgeNotFound("등록된 안내가 없습니다.");
      if (current.revision !== revision) throw new KnowledgeConflict("다른 관리자가 변경했습니다. 다시 확인해 주세요.");
      if (current.kind !== input.kind) throw new KnowledgeValidationError("등록된 안내의 종류는 변경할 수 없습니다.");
      entryId = current.entryId;
      await tx.update(aiKnowledgeEntries).set({ ...values, revision: current.revision + 1, updatedByStaffId: actorId, updatedAt: new Date() })
        .where(eq(aiKnowledgeEntries.entryId, entryId));
    }
    if (patch) await saveKnowledgeSourcesInTransaction(tx, entryId, patch, actorId);
    await tx.insert(auditLogs).values({ staffId: actorId, actionType: create ? "AI_KNOWLEDGE_CREATE" : "AI_KNOWLEDGE_UPDATE",
      entityType: "AI_KNOWLEDGE", entityId: entryId, description: input.kind });
    return { entryId };
  }); } catch (error) {
    if (error instanceof KnowledgeLocalizationConflict) throw new KnowledgeConflict("다른 관리자가 번역용 원문을 변경했습니다. 다시 확인해 주세요.");
    throw error;
  }
}
