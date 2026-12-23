import "server-only";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { aiKnowledgeEntries } from "@/db/schema";
import { loadQrMenuCatalog } from "@/lib/qr-menu-catalog";
import { getAssistantPolicy } from "@/lib/ai-assistant-policy";
import { buildPublicAiRequest, buildStaffPublicAiRequest } from "@/lib/ai-public-request-model";
import { resolveAiStaffIdentity } from "@/lib/ai-staff-identity";

export async function loadPublicAiRequestData() {
  const catalog = await loadQrMenuCatalog({ includeShortDescriptions: true });
  const visible = catalog.menus.filter(menu => !("qrCartOnly" in menu && menu.qrCartOnly));
  const visibleIds = visible.map(menu => menu.menuId);
  const knowledge = await db.select({ kind: aiKnowledgeEntries.kind, title: aiKnowledgeEntries.title, content: aiKnowledgeEntries.content })
    .from(aiKnowledgeEntries).where(and(eq(aiKnowledgeEntries.purpose, "STORE_INFO"), eq(aiKnowledgeEntries.enabled, 1), visibleIds.length ? or(isNull(aiKnowledgeEntries.menuId), inArray(aiKnowledgeEntries.menuId, visibleIds)) : isNull(aiKnowledgeEntries.menuId)))
    .orderBy(aiKnowledgeEntries.sortOrder, aiKnowledgeEntries.entryId).limit(1001);
  return { menus: visible, knowledge };
}

export async function loadAssistantRequestData(audience: "CUSTOMER" | "STAFF") {
  const purpose = audience === "CUSTOMER" ? "CUSTOMER_ROLE" : "STAFF_ROLE";
  const [roles, publicData] = await Promise.all([
    db.select({ title: aiKnowledgeEntries.title, content: aiKnowledgeEntries.content })
      .from(aiKnowledgeEntries).where(and(eq(aiKnowledgeEntries.purpose, purpose), eq(aiKnowledgeEntries.enabled, 1)))
      .orderBy(aiKnowledgeEntries.sortOrder, aiKnowledgeEntries.entryId).limit(1001),
    audience === "CUSTOMER" ? loadPublicAiRequestData() : { menus: [], knowledge: [] },
  ]);
  return { ...publicData, roles };
}

/** This prepares public data only; it does not authorize, count, or call a model. */
async function prepare(input: { question: string; language: "ko" | "en" | "ja" | "zh-CN" | "zh-TW" }, audience: "CUSTOMER" | "STAFF") {
  const [policy, publicData] = await Promise.all([getAssistantPolicy(), loadAssistantRequestData(audience)]);
  const data = { policy, language: input.language, question: input.question, ...publicData };
  return audience === "CUSTOMER" ? buildPublicAiRequest(data) : buildStaffPublicAiRequest(data);
}

export async function preparePublicAiRequest(input: { question: string; language: "ko" | "en" | "ja" | "zh-CN" | "zh-TW" }) { return prepare(input, "CUSTOMER"); }

/** Identifies the staff member but does not grant an AI purpose or access to private data. */
export async function prepareStaffPublicAiRequest(program: "POS" | "HOS", input: { question: string; language: "ko" | "en" | "ja" | "zh-CN" | "zh-TW" }) {
  const identity = await resolveAiStaffIdentity(program);
  if (!identity) throw new Error("STAFF_AUTH_REQUIRED");
  return { identity, request: await prepare(input, "STAFF") };
}
