import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, systemSettings } from "@/db/schema";
import { encryptOpenAiKey, decryptOpenAiKey } from "@/lib/openai-key-crypto";
import { getApiMasterKey, openAiCostsCredential, readApiCiphertext } from "@/lib/api-master-key";
import { openAiCostsPath, parseOpenAiCostsPage } from "@/lib/openai-costs-model";

const { meta: metaKey, chunks } = openAiCostsCredential;
type Meta = { revision:number; projectId:string|null; parts:number };
export function readCostsMeta(raw?: string):Meta {
  if (!raw) return { revision:0, projectId:null, parts:0 };
  const meta = JSON.parse(raw) as Meta;
  if (!Number.isSafeInteger(meta.revision) || meta.revision < 0 || !Number.isInteger(meta.parts) || meta.parts < 0 || meta.parts > 4 || !(meta.projectId === null || typeof meta.projectId === "string" && /^proj_[A-Za-z0-9_-]{1,150}$/.test(meta.projectId)) || (meta.parts > 0) !== (meta.projectId !== null)) throw new Error("COSTS_CONFIG_INVALID");
  return meta;
}
export async function getCostsCredentialState() {
  const [row] = await db.select().from(systemSettings).where(eq(systemSettings.settingKey, metaKey));
  const meta = readCostsMeta(row?.settingValue);
  return { configured:meta.parts > 0, projectId:meta.projectId, revision:meta.revision };
}
export async function saveCostsCredential(input:{ key:string; projectId:string; revision:number; remove:boolean }, actor:number) {
  if (!Number.isSafeInteger(input.revision) || input.revision < 0 || typeof input.remove !== "boolean" || typeof input.key !== "string" || typeof input.projectId !== "string") throw new Error("INVALID_CONFIG");
  if (!input.remove && (!/^proj_[A-Za-z0-9_-]{1,150}$/.test(input.projectId) || input.key.length < 16 || input.key.length > 512 || !/^[\x21-\x7e]+$/.test(input.key))) throw new Error("INVALID_CONFIG");
  await db.transaction(async tx => {
    await tx.insert(systemSettings).values({ settingKey:metaKey, settingValue:JSON.stringify({ revision:0, projectId:null, parts:0 }) }).onDuplicateKeyUpdate({ set:{ settingValue:sql`${systemSettings.settingValue}` } });
    const [row] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, metaKey)).for("update");
    const old = readCostsMeta(row.settingValue); if (old.revision !== input.revision || !Number.isSafeInteger(old.revision + 1)) throw new Error("CONFIG_CONFLICT");
    const previous = await tx.select().from(systemSettings).where(inArray(systemSettings.settingKey, chunks));
    const ciphertext = readApiCiphertext(new Map(previous.map(piece => [piece.settingKey, piece.settingValue])), openAiCostsCredential, old.parts);
    const master = !input.remove || ciphertext ? await getApiMasterKey() : null;
    if (ciphertext && master) decryptOpenAiKey(ciphertext, master);
    const parts = !input.remove && master ? encryptOpenAiKey(input.key, master).match(/.{1,240}/g) ?? [] : [];
    if (parts.length > chunks.length) throw new Error("INVALID_CONFIG");
    await tx.delete(systemSettings).where(inArray(systemSettings.settingKey, chunks));
    if (parts.length) await tx.insert(systemSettings).values(parts.map((value,i) => ({ settingKey:chunks[i], settingValue:value, updatedByStaffId:actor })));
    const meta:Meta = { revision:old.revision+1, projectId:input.remove ? null : input.projectId, parts:parts.length };
    await tx.update(systemSettings).set({ settingValue:JSON.stringify(meta), updatedByStaffId:actor, updatedAt:new Date() }).where(eq(systemSettings.settingKey,metaKey));
    await tx.insert(auditLogs).values({ staffId:actor, actionType:input.remove ? "AI_COSTS_KEY_DELETE" : "AI_COSTS_KEY_SAVE", entityType:"AI_SETTINGS", description:"SUCCESS" });
  });
}
/** Mock transport only; never loads a real credential or makes an external request. */
export async function queryCostsMock(input:{ key:string; projectId:string; start:number; end:number }, transport:(path:string, authorization:string)=>Promise<Response>) {
  if (process.env.NODE_ENV !== "test") throw new Error("COSTS_TRANSPORT_DISABLED");
  const response = await transport(openAiCostsPath(input.projectId,input.start,input.end), `Bearer ${input.key}`);
  if (!response.ok) throw new Error("COSTS_QUERY_FAILED");
  return parseOpenAiCostsPage(await response.json(),input.projectId,input.start,input.end);
}
/** Used only by future approved transport; no public API returns the decrypted value. */
export async function readCostsCredentialForFuture() {
  if (process.env.NODE_ENV !== "test") throw new Error("COSTS_TRANSPORT_DISABLED");
  const rows = await db.select().from(systemSettings).where(inArray(systemSettings.settingKey, [metaKey,...chunks]));
  const meta = readCostsMeta(rows.find(row => row.settingKey === metaKey)?.settingValue);
  if (!meta.parts || !meta.projectId) return null;
  const pieces = chunks.slice(0,meta.parts).map(key => rows.find(row => row.settingKey === key)?.settingValue);
  if (pieces.some(piece => !piece)) throw new Error("COSTS_CONFIG_INVALID");
  return { projectId:meta.projectId, key:decryptOpenAiKey(pieces.join(""), await getApiMasterKey()) };
}
