import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiModelDiscoveries, aiModelDiscoverySnapshots, auditLogs, staff, systemSettings } from "@/db/schema";
import { decryptOpenAiKey, encryptOpenAiKey } from "@/lib/openai-key-crypto";
import { ApiMasterKeyError, getApiMasterKey, openAiCredential, readApiCiphertext, type ApiCredentialError } from "@/lib/api-master-key";
import { API_CREDENTIAL_MESSAGES, EMPTY_OPENAI_INFO, OPENAI_INFO_FIELDS, type OpenAiManagementInfo } from "@/lib/openai-management-model";
import { getCurrentAdminStaff, requireOwnerSecurityAccess } from "@/lib/admin-auth";
const validModelId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_.:-]{1,160}$/.test(id);

const { meta: metaKey, chunks: chunkKeys } = openAiCredential;
// Only current management fields are read or written. Retired billing rows are preserved.
const infoKeys = OPENAI_INFO_FIELDS.map(field => `api_openai_v1_info_${field}`);
const connectionKey = "api_openai_v1_connection";
const catalogKey = "api_openai_v1_models";
const probeAttemptKey = "api_openai_v1_probe_attempt";
const allKeys = [metaKey, ...chunkKeys, ...infoKeys, connectionKey, catalogKey];
type Meta = { enabled: boolean; suffix: string | null; parts: number; revision: number; keyGeneration: number };
const empty: Meta = { enabled: false, suffix: null, parts: 0, revision: 0, keyGeneration: 0 };
type Row = { settingKey: string; settingValue: string };
export class OpenAiSettingsError extends Error {
  constructor(message: string, public readonly reason?: ApiCredentialError) { super(message); }
}
export class OpenAiSettingsConflict extends OpenAiSettingsError {}

async function requireMasterKey(existing: string | null) {
  const key = await getApiMasterKey();
  if (existing) {
    try { decryptOpenAiKey(existing, key); } catch { throw new ApiMasterKeyError("DECRYPTION_ERROR"); }
  }
  return key;
}

function credentialError(error: unknown): ApiCredentialError {
  return error instanceof ApiMasterKeyError ? error.reason : "DECRYPTION_ERROR";
}

function parseMeta(value: string | undefined): Meta {
  if (!value) return empty;
  try {
    const meta = JSON.parse(value) as Meta;
    meta.revision ??= 0;
    meta.keyGeneration ??= 0;
    if (typeof meta.enabled !== "boolean" || !Number.isInteger(meta.parts) || meta.parts < 0 || meta.parts > chunkKeys.length ||
      !Number.isSafeInteger(meta.revision) || meta.revision < 0 || !Number.isSafeInteger(meta.keyGeneration) || meta.keyGeneration < 0 ||
      !(meta.suffix === null || (typeof meta.suffix === "string" && /^[\x21-\x7e]{4}$/.test(meta.suffix))) ||
      (meta.parts === 0 && (meta.enabled || meta.suffix !== null)) || (meta.parts > 0 && meta.suffix === null)) throw new Error();
    return meta;
  } catch { throw new ApiMasterKeyError("DECRYPTION_ERROR"); }
}

function decodeRows(rows: Row[]) {
  const values = new Map(rows.map(row => [row.settingKey, row.settingValue]));
  const meta = parseMeta(values.get(metaKey));
  const encrypted = readApiCiphertext(values, openAiCredential, meta.parts);
  const info = { ...EMPTY_OPENAI_INFO };
  OPENAI_INFO_FIELDS.forEach((field, index) => { info[field] = values.get(infoKeys[index]) ?? ""; });
  return { meta, encrypted, info, connection: values.get(connectionKey), catalog: values.get(catalogKey) };
}

function decodeCatalog(value: string | undefined, generation: number) {
  try {
    const data = value ? JSON.parse(value) : null;
    if (!data || data.generation !== generation || !Array.isArray(data.ids) || data.ids.length > 20 ||
      data.ids.some((id: unknown) => !validModelId(id)) ||
      typeof data.checkedAt !== "string" || !Number.isFinite(Date.parse(data.checkedAt))) return null;
    return { ids: [...new Set<string>(data.ids)], checkedAt: data.checkedAt };
  } catch { return null; }
}

export async function getOpenAiModelCatalog() {
  const { meta, encrypted, catalog, connection } = decodeRows(await readRows());
  let lastLookup: { status:string; checkedAt:string } | null = null;
  try {
    const result=connection?JSON.parse(connection):null;
    if(result&&result.generation===meta.keyGeneration&&typeof result.status==="string"&&typeof result.checkedAt==="string"&&Number.isFinite(Date.parse(result.checkedAt))) {
      lastLookup={status:result.status,checkedAt:result.checkedAt};
    }
  } catch { /* Invalid lookup metadata is not trusted. */ }
  return { configured: Boolean(encrypted), catalog: encrypted ? decodeCatalog(catalog, meta.keyGeneration) : null, lastLookup };
}

/** AI settings holds its own lock first; this locks the key generation until settings commit. */
export async function getOpenAiModelsForUpdate(tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) {
  const [row] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, metaKey)).for("update");
  const meta = parseMeta(row?.settingValue);
  const [stored] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, catalogKey)).for("update");
  return meta.parts ? decodeCatalog(stored?.settingValue, meta.keyGeneration)?.ids ?? [] : [];
}

/** One read snapshot binds the key and its most recent accessible-model list. */
export async function getEnabledOpenAiModelContext() {
  const { meta, encrypted, catalog } = decodeRows(await readRows());
  if (!meta.enabled || !encrypted) return null;
  let master: Buffer;
  try { master = await getApiMasterKey(); } catch (error) { throw new OpenAiSettingsError("저장된 OpenAI API 키를 안전하게 불러올 수 없습니다.", credentialError(error)); }
  let key: string;
  try { key = decryptOpenAiKey(encrypted, master); } catch { throw new OpenAiSettingsError("저장된 OpenAI API 키를 안전하게 불러올 수 없습니다.", "DECRYPTION_ERROR"); }
  return { key, keyGeneration: meta.keyGeneration, modelIds: decodeCatalog(catalog, meta.keyGeneration)?.ids ?? [] };
}

async function readRows() {
  return db.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue,
    updatedAt: systemSettings.updatedAt, updatedByStaffId: systemSettings.updatedByStaffId, updatedByName: staff.name })
    .from(systemSettings).leftJoin(staff, eq(staff.staffId, systemSettings.updatedByStaffId))
    .where(inArray(systemSettings.settingKey, allKeys));
}

export async function getOpenAiAdminState() {
  const rows = await readRows();
  const { meta, encrypted, info, connection } = decodeRows(rows);
  const row = rows.find(item => item.settingKey === metaKey);
  let securityError: ApiCredentialError | null = null;
  try { await requireMasterKey(encrypted); } catch (error) { securityError = credentialError(error); }
  let connectionState: { status: string; checkedAt: string; durationMs: number; staffId: number } | null = null;
  try {
    const value = connection ? JSON.parse(connection) : null;
    if (value && value.generation === meta.keyGeneration && ["OK", "AUTH_FAILED", "FORBIDDEN", "RATE_LIMIT", "QUOTA_EXCEEDED", "SERVER_ERROR", "NETWORK_ERROR", "TIMEOUT", "INVALID_RESPONSE", "UNKNOWN", "CANCELLED", "MODEL_UNAVAILABLE"].includes(value.status) && typeof value.checkedAt === "string" && Number.isFinite(Date.parse(value.checkedAt)) &&
      Number.isSafeInteger(value.durationMs) && value.durationMs >= 0 && Number.isSafeInteger(value.staffId) && value.staffId > 0) connectionState = { status: value.status, checkedAt: value.checkedAt, durationMs: value.durationMs, staffId: value.staffId };
  } catch { /* Corrupted connection metadata is not trusted. */ }
  const connectionRow = rows.find(item => item.settingKey === connectionKey);
  return { configured: Boolean(encrypted), maskedKey: encrypted && meta.suffix ? `••••••••${meta.suffix}` : null,
    enabled: Boolean(encrypted && meta.enabled), masterKeyConfigured: securityError === null, credentialError: securityError, updatedAt: row?.updatedAt ?? null,
    updatedByStaffId: row?.updatedByStaffId ?? null, updatedByName: row?.updatedByName ?? null, revision: meta.revision, info,
    connection: connectionState ? { ...connectionState, staffName: connectionRow?.updatedByName ?? null } : null };
}

/** The caller must remain server-only. A missing, disabled or invalid key cannot be used. */
export async function getEnabledOpenAiApiKey(): Promise<string | null> {
  const { meta, encrypted } = decodeRows(await readRows());
  if (!meta.enabled || !encrypted) return null;
  let master: Buffer;
  try { master = await getApiMasterKey(); } catch (error) { throw new OpenAiSettingsError("저장된 OpenAI API 키를 안전하게 불러올 수 없습니다.", credentialError(error)); }
  try { return decryptOpenAiKey(encrypted, master); }
  catch { throw new OpenAiSettingsError("저장된 OpenAI API 키를 안전하게 불러올 수 없습니다.", "DECRYPTION_ERROR"); }
}

/** The OFF exception is restricted to a freshly reauthenticated security owner. */
export async function getOwnerProbeCredential() {
  if (await requireOwnerSecurityAccess()) throw new OpenAiSettingsError("OWNER 인증이 필요합니다.");
  const actor = await getCurrentAdminStaff();
  if (!actor) throw new OpenAiSettingsError("OWNER 인증이 필요합니다.");
  const { meta, encrypted } = decodeRows(await readRows());
  if (!encrypted) throw new OpenAiSettingsError("API 키가 등록되지 않았습니다.");
  let master: Buffer;
  try { master = await getApiMasterKey(); } catch (error) { const reason = credentialError(error); throw new OpenAiSettingsError(API_CREDENTIAL_MESSAGES[reason], reason); }
  let key: string;
  try { key = decryptOpenAiKey(encrypted, master); } catch { throw new OpenAiSettingsError(API_CREDENTIAL_MESSAGES.DECRYPTION_ERROR, "DECRYPTION_ERROR"); }
  return { key, generation: meta.keyGeneration, actorId: actor.staffId };
}

export async function saveOpenAiProbeResult(input: { generation: number; status: string; checkedAt: string; durationMs: number; staffId: number; modelIds?: string[] }) {
  if (await requireOwnerSecurityAccess()) throw new OpenAiSettingsError("OWNER 인증이 필요합니다.");
  const actor = await getCurrentAdminStaff();
  if (!actor || actor.staffId !== input.staffId) throw new OpenAiSettingsError("OWNER 인증이 필요합니다.");
  if (input.status === "OK" && !Array.isArray(input.modelIds)) throw new OpenAiSettingsError("모델 목록을 안전하게 저장할 수 없습니다.");
  return db.transaction(async tx => {
    const [row] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, metaKey)).for("update");
    const meta = parseMeta(row?.settingValue);
    if (!row || !meta.parts || meta.keyGeneration !== input.generation) return false;
    const { modelIds, ...result } = input;
    const value = JSON.stringify(result);
    await tx.insert(systemSettings).values({ settingKey: connectionKey, settingValue: value, updatedByStaffId: actor.staffId })
      .onDuplicateKeyUpdate({ set: { settingValue: value, updatedByStaffId: actor.staffId, updatedAt: new Date() } });
    if (input.status === "OK" && modelIds) {
      const discovered = [...new Set(modelIds)];
      if (discovered.length > 5000 || discovered.some(id => !/^[A-Za-z0-9_.:-]{1,160}$/.test(id))) throw new OpenAiSettingsError("모델 목록을 안전하게 저장할 수 없습니다.");
      // Snapshot and connection result are committed under the same key-generation lock.
      await tx.delete(aiModelDiscoveries).where(eq(aiModelDiscoveries.keyGeneration,meta.keyGeneration));
      const checkedAt = new Date(input.checkedAt);
      await tx.insert(aiModelDiscoverySnapshots).values({ keyGeneration:meta.keyGeneration, checkedAt, status:"OK" })
        .onDuplicateKeyUpdate({ set: { checkedAt, status:"OK" } });
      for (let offset = 0; offset < discovered.length; offset += 200) {
        await tx.insert(aiModelDiscoveries).values(discovered.slice(offset,offset+200).map(modelId => ({ keyGeneration:meta.keyGeneration, modelId, checkedAt })));
      }
      // The full generation-bound discovery list is stored separately. Keep only a bounded
      // compatibility catalog; inclusion here does not grant model or price approval.
      const ids: string[] = [];
      for (const id of discovered) {
        if (ids.length >= 20 || JSON.stringify({ generation: meta.keyGeneration, ids: [...ids, id], checkedAt: input.checkedAt }).length > 255) break;
        ids.push(id);
      }
      const catalog = JSON.stringify({ generation: meta.keyGeneration, ids, checkedAt: input.checkedAt });
      if (catalog.length > 255) throw new OpenAiSettingsError("모델 목록 저장 한도를 초과했습니다.");
      await tx.insert(systemSettings).values({ settingKey: catalogKey, settingValue: catalog, updatedByStaffId: actor.staffId })
        .onDuplicateKeyUpdate({ set: { settingValue: catalog, updatedByStaffId: actor.staffId, updatedAt: new Date() } });
    } else if (input.status !== "OK") {
      // Keep the last successful snapshot for display. The current failed connection
      // status still makes accessibleForUpdate fail closed for selection and execution.
      const checkedAt = new Date(input.checkedAt);
      await tx.insert(aiModelDiscoverySnapshots).values({ keyGeneration:meta.keyGeneration, checkedAt, status:"FAILED" })
        .onDuplicateKeyUpdate({ set: { checkedAt, status:"FAILED" } });
    }
    return true;
  });
}

export async function reserveOpenAiProbeAttempt(actorId: number) {
  if (await requireOwnerSecurityAccess()) throw new OpenAiSettingsError("OWNER 인증이 필요합니다.");
  const actor = await getCurrentAdminStaff();
  if (!actor || actor.staffId !== actorId) throw new OpenAiSettingsError("OWNER 인증이 필요합니다.");
  return db.transaction(async tx => {
    await tx.insert(systemSettings).values({ settingKey: probeAttemptKey, settingValue: "0" })
      .onDuplicateKeyUpdate({ set: { settingValue: sql`${systemSettings.settingValue}` } });
    const [row] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, probeAttemptKey)).for("update");
    const previous = Number(row.settingValue);
    if (!Number.isSafeInteger(previous) || previous < 0) throw new OpenAiSettingsError("연결 테스트 상태를 확인해 주세요.");
    const now = Date.now();
    if (now - previous < 10000) return false;
    await tx.update(systemSettings).set({ settingValue: String(now), updatedByStaffId: actor.staffId, updatedAt: new Date() }).where(eq(systemSettings.settingKey, probeAttemptKey));
    return true;
  });
}

export async function saveOpenAiSettings(input: { apiKey: string; enabled: boolean; revision: number; info: OpenAiManagementInfo }, actorId: number) {
  const key = input.apiKey;
  if (key && (key.length < 16 || key.length > 512 || !/^[\x21-\x7e]+$/.test(key))) throw new OpenAiSettingsError("API 키 입력값을 확인해 주세요.");
  await db.transaction(async tx => {
    await tx.insert(systemSettings).values({ settingKey: metaKey, settingValue: JSON.stringify(empty) })
      .onDuplicateKeyUpdate({ set: { settingValue: sql`${systemSettings.settingValue}` } });
    await tx.select({ settingKey: systemSettings.settingKey }).from(systemSettings).where(eq(systemSettings.settingKey, metaKey)).for("update");
    const existing = decodeRows(await tx.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue })
      .from(systemSettings).where(inArray(systemSettings.settingKey, allKeys)));
    if (input.revision !== existing.meta.revision) throw new OpenAiSettingsConflict("다른 관리자가 설정을 변경했습니다. 다시 불러와 확인해 주세요.");
    if (input.enabled && !key && !existing.encrypted) throw new OpenAiSettingsError("API 키를 등록한 후 사용을 허용해 주세요.");
    const master = key || existing.encrypted ? await requireMasterKey(existing.encrypted) : null;
    const encrypted = key && master ? encryptOpenAiKey(key, master) : null;
    const nextEncrypted = encrypted ?? existing.encrypted;
    const infoChanged = OPENAI_INFO_FIELDS.some(field => input.info[field] !== existing.info[field]);
    const actions = [...(encrypted ? [existing.encrypted ? "CHANGE" : "REGISTER"] : []),
      ...(infoChanged ? ["INFO_UPDATE"] : []),
      ...(existing.meta.enabled !== input.enabled ? [input.enabled ? "ENABLE" : "DISABLE"] : [])];
    if (!actions.length) return;
    const chunks = nextEncrypted?.match(/.{1,240}/g) ?? [];
    if (chunks.length > chunkKeys.length) throw new OpenAiSettingsError("API 키 길이를 확인해 주세요.");
    if (encrypted) {
      await tx.delete(systemSettings).where(inArray(systemSettings.settingKey, chunkKeys));
      await tx.insert(systemSettings).values(chunks.map((value, index) => ({ settingKey: chunkKeys[index], settingValue: value, updatedByStaffId: actorId })));
    }
    for (let i = 0; i < OPENAI_INFO_FIELDS.length; i++) {
      const field = OPENAI_INFO_FIELDS[i], value = input.info[field];
      if (value === existing.info[field]) continue;
      if (!value) await tx.delete(systemSettings).where(eq(systemSettings.settingKey, infoKeys[i]));
      else await tx.insert(systemSettings).values({ settingKey: infoKeys[i], settingValue: value, updatedByStaffId: actorId })
        .onDuplicateKeyUpdate({ set: { settingValue: value, updatedByStaffId: actorId, updatedAt: new Date() } });
    }
    if (encrypted) await tx.delete(systemSettings).where(inArray(systemSettings.settingKey, [connectionKey, catalogKey]));
    const meta: Meta = { enabled: input.enabled, suffix: key ? key.slice(-4) : existing.meta.suffix, parts: chunks.length, revision: existing.meta.revision + 1,
      keyGeneration: existing.meta.keyGeneration + (encrypted ? 1 : 0) };
    await tx.update(systemSettings).set({ settingValue: JSON.stringify(meta), updatedAt: new Date(), updatedByStaffId: actorId }).where(eq(systemSettings.settingKey, metaKey));
    await tx.insert(auditLogs).values(actions.map(action => ({ staffId: actorId, actionType: `API_${action}`,
      entityType: "EXTERNAL_API", description: JSON.stringify({ provider: "OpenAI", result: "SUCCESS" }) })));
  });
}

export async function deleteOpenAiSettings(actorId: number, revision: number) {
  await db.transaction(async tx => {
    const [row] = await tx.select().from(systemSettings).where(eq(systemSettings.settingKey, metaKey)).for("update");
    const meta = parseMeta(row?.settingValue);
    if (meta.revision !== revision) throw new OpenAiSettingsConflict("다른 관리자가 설정을 변경했습니다. 다시 불러와 확인해 주세요.");
    const existing = decodeRows(await tx.select({ settingKey: systemSettings.settingKey, settingValue: systemSettings.settingValue })
      .from(systemSettings).where(inArray(systemSettings.settingKey, [metaKey, ...chunkKeys])));
    if (!existing.encrypted) return;
    await requireMasterKey(existing.encrypted);
    await tx.delete(systemSettings).where(inArray(systemSettings.settingKey, chunkKeys));
    await tx.delete(systemSettings).where(inArray(systemSettings.settingKey, [connectionKey, catalogKey]));
    await tx.update(systemSettings).set({ settingValue: JSON.stringify({ ...empty, revision: meta.revision + 1, keyGeneration: meta.keyGeneration + 1 }), updatedAt: new Date(), updatedByStaffId: actorId }).where(eq(systemSettings.settingKey, metaKey));
    await tx.insert(auditLogs).values({ staffId: actorId, actionType: "API_DELETE", entityType: "EXTERNAL_API",
      description: JSON.stringify({ provider: "OpenAI", result: "SUCCESS" }) });
  });
}
