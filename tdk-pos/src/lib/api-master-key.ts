import "server-only";
import { execFile } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { constants } from "node:fs";
import { link, lstat, mkdir, open, readFile, realpath, unlink } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseEnv, promisify } from "node:util";
import { decryptOpenAiKey, readApiEncryptionKey } from "@/lib/openai-key-crypto";
import { API_CREDENTIAL_MESSAGES } from "@/lib/openai-management-model";

type DatabaseName = "TDK_POS_TEST" | "TDK_POS";
export type ApiCredentialError = keyof typeof API_CREDENTIAL_MESSAGES;

export class ApiMasterKeyError extends Error {
  constructor(public readonly reason: ApiCredentialError) { super(API_CREDENTIAL_MESSAGES[reason]); }
}

function credentialRecord(prefix: string) {
  return { meta: `${prefix}_meta`, chunks: Array.from({ length: 4 }, (_, i) => `${prefix}_secret_${i}`) };
}

export const openAiCredential = credentialRecord("api_openai_v1");
export const openAiCostsCredential = credentialRecord("api_openai_costs_v1");
const credentialRecords = [openAiCredential, openAiCostsCredential];
export const apiCredentialSettingKeys = credentialRecords.flatMap(record => [record.meta, ...record.chunks]);

export function readApiCiphertext(values: ReadonlyMap<string, string>, record: typeof openAiCredential, parts: number) {
  const chunks = record.chunks.map(key => values.get(key));
  if (!Number.isInteger(parts) || parts < 0 || parts > chunks.length ||
    chunks.some((chunk, i) => i < parts ? !chunk : chunk !== undefined)) throw new ApiMasterKeyError("DECRYPTION_ERROR");
  return parts ? chunks.join("") : null;
}

function storedCiphertexts(values: ReadonlyMap<string, string>) {
  try {
    return credentialRecords.map(record => {
      const raw = values.get(record.meta);
      const parts = raw === undefined ? 0 : JSON.parse(raw).parts;
      return readApiCiphertext(values, record, parts);
    }).filter((value): value is string => value !== null);
  } catch { throw new ApiMasterKeyError("DECRYPTION_ERROR"); }
}

function verifyCiphertexts(ciphertexts: string[], key: Buffer) {
  try { for (const ciphertext of ciphertexts) decryptOpenAiKey(ciphertext, key); }
  catch { throw new ApiMasterKeyError("DECRYPTION_ERROR"); }
}

function databaseName(env: NodeJS.ProcessEnv): DatabaseName {
  const scope = env.TDK_API_SECRET_SCOPE ?? (env.NODE_ENV === "production" ? "PRODUCTION" : "TEST");
  if (scope === "TEST" && env.DB_NAME === "TDK_POS_TEST" && ["development", "production", "test"].includes(env.NODE_ENV ?? "")) return "TDK_POS_TEST";
  if (scope === "PRODUCTION" && env.DB_NAME === "TDK_POS" && env.NODE_ENV === "production") return "TDK_POS";
  throw new ApiMasterKeyError("MASTER_KEY_ERROR");
}

const execFileAsync = promisify(execFile);
const windowsAcl = `
$ErrorActionPreference = 'Stop'
$path = $env:TDK_SECRET_ACL_TARGET
$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
if ($env:TDK_SECRET_ACL_CREATE -eq '1' -and -not [IO.Directory]::Exists($path)) {
  $security = New-Object System.Security.AccessControl.DirectorySecurity
  $security.SetAccessRuleProtection($true, $false)
  $security.SetOwner($sid)
  $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
  $security.AddAccessRule($rule)
  [void][IO.Directory]::CreateDirectory($path, $security)
}
$acl = Get-Acl -LiteralPath $path
$trusted = @($sid.Value, 'S-1-5-18', 'S-1-5-32-544')
if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $trusted) { exit 1 }
foreach ($rule in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
  if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $trusted) { exit 1 }
}
`;

async function checkWindowsAcl(path: string, create = false) {
  await execFileAsync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(windowsAcl, "utf16le").toString("base64")], {
      env: { ...process.env, TDK_API_ENCRYPTION_KEY: undefined, TDK_SECRET_ACL_TARGET: path, TDK_SECRET_ACL_CREATE: create ? "1" : "0" },
      windowsHide: true, timeout: 10000,
    });
}

function errorCode(error: unknown) { return (error as NodeJS.ErrnoException | undefined)?.code; }

async function readLegacyKey(env: NodeJS.ProcessEnv, dbName: DatabaseName, cwd: string) {
  const injected = env.TDK_API_ENCRYPTION_KEY;
  let testFile: string | undefined;
  if (dbName === "TDK_POS_TEST" && env.NODE_ENV === "development") {
    const path = join(cwd, ".env.test-ai.local");
    const stat = await lstat(path).catch(error => { if (errorCode(error) !== "ENOENT") throw error; });
    if (stat) {
      if (!stat.isFile() || stat.size > 4096) throw new ApiMasterKeyError("MASTER_KEY_ERROR");
      if (process.platform === "win32") await checkWindowsAcl(path);
      else if (stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0) throw new ApiMasterKeyError("MASTER_KEY_ERROR");
      const { TDK_API_ENCRYPTION_KEY } = parseEnv(await readFile(path, "utf8"));
      if (!TDK_API_ENCRYPTION_KEY) throw new ApiMasterKeyError("MASTER_KEY_ERROR");
      testFile = TDK_API_ENCRYPTION_KEY;
    }
  }
  if (injected !== undefined && testFile !== undefined && injected.toLowerCase() !== testFile.toLowerCase()) throw new ApiMasterKeyError("DECRYPTION_ERROR");
  const value = injected ?? testFile;
  return value === undefined ? null : readApiEncryptionKey(value);
}

function storageRoot(env: NodeJS.ProcessEnv, dbName: DatabaseName) {
  if (env.TDK_API_SECRET_DIRECTORY) return env.TDK_API_SECRET_DIRECTORY;
  if (dbName !== "TDK_POS_TEST" || env.NODE_ENV !== "development") return null;
  const userData = process.platform === "win32" ? env.LOCALAPPDATA : env.XDG_DATA_HOME || (env.HOME && join(env.HOME, ".local", "share"));
  return userData ? join(userData, "TDKON", "Secrets") : null;
}

async function prepareDirectory(root: string, dbName: DatabaseName, cwd: string) {
  if (!isAbsolute(root)) throw new ApiMasterKeyError("MASTER_KEY_ERROR");
  const path = resolve(root, dbName);
  const assertOutsideProject = (target: string, project: string) => {
    const rel = relative(project, target);
    if (rel === "" || (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`))) throw new ApiMasterKeyError("MASTER_KEY_ERROR");
  };
  assertOutsideProject(path, cwd);
  const project = await realpath(cwd);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const target = join(await realpath(root), dbName);
  assertOutsideProject(target, project);
  const publicPath = await realpath(join(project, "public")).catch(error => { if (errorCode(error) !== "ENOENT") throw error; });
  if (publicPath) assertOutsideProject(target, publicPath);
  if (process.platform === "win32") {
    const existing = await lstat(path).catch(error => { if (errorCode(error) !== "ENOENT") throw error; });
    if (existing && !existing.isDirectory()) throw new ApiMasterKeyError("MASTER_KEY_ERROR");
    await checkWindowsAcl(path, true);
  } else {
    await mkdir(path, { mode: 0o700 }).catch(error => { if (errorCode(error) !== "EEXIST") throw error; });
    const stat = await lstat(path);
    if (!stat.isDirectory() || stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0) throw new ApiMasterKeyError("MASTER_KEY_ERROR");
  }
  return path;
}

async function readStoredKey(path: string, dbName: DatabaseName) {
  const stat = await lstat(path).catch(error => { if (errorCode(error) !== "ENOENT") throw error; });
  if (!stat) return null;
  if (!stat.isFile() || stat.size > 256) throw new ApiMasterKeyError("DECRYPTION_ERROR");
  if (process.platform === "win32") await checkWindowsAcl(path);
  else if (stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0) throw new ApiMasterKeyError("MASTER_KEY_ERROR");
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const contents = JSON.parse(await handle.readFile("utf8"));
    if (contents.database !== dbName || typeof contents.key !== "string") throw new Error();
    return readApiEncryptionKey(contents.key);
  } catch { throw new ApiMasterKeyError("DECRYPTION_ERROR"); }
  finally { await handle.close(); }
}

async function publishKey(directory: string, path: string, dbName: DatabaseName, key: Buffer) {
  const temporary = join(directory, `.master-key-${randomBytes(16).toString("hex")}.tmp`);
  const handle = await open(temporary, "wx", 0o600);
  try {
    try {
      await handle.writeFile(JSON.stringify({ database: dbName, key: key.toString("hex") }) + "\n");
      await handle.sync();
    } finally { await handle.close(); }
    // Publishing a complete file via a hard link makes the final name exclusive across processes.
    await link(temporary, path).catch(error => { if (errorCode(error) !== "EEXIST") throw error; });
  } finally { await unlink(temporary); }
}

async function syncDirectory(path: string) {
  if (process.platform === "win32") return;
  const handle = await open(path, "r");
  try { await handle.sync(); } finally { await handle.close(); }
}

export async function loadApiMasterKey(env: NodeJS.ProcessEnv, readCredentials: (database: DatabaseName) => Promise<ReadonlyMap<string, string>>, cwd = process.cwd()) {
  try {
    const dbName = databaseName(env);
    const ciphertexts = storedCiphertexts(await readCredentials(dbName));
    const legacy = await readLegacyKey(env, dbName, cwd).catch(error => {
      if (ciphertexts.length && !(error instanceof ApiMasterKeyError)) throw new ApiMasterKeyError("DECRYPTION_ERROR");
      throw error;
    });
    const root = storageRoot(env, dbName);
    if (!root) {
      if (!legacy) throw new ApiMasterKeyError(ciphertexts.length ? "DECRYPTION_ERROR" : "MASTER_KEY_ERROR");
      verifyCiphertexts(ciphertexts, legacy);
      return legacy;
    }

    const directory = await prepareDirectory(root, dbName, cwd);
    const path = join(directory, "master-key.json");
    let stored = await readStoredKey(path, dbName);
    if (!stored) {
      if (!legacy && ciphertexts.length) throw new ApiMasterKeyError("DECRYPTION_ERROR");
      if (legacy) verifyCiphertexts(ciphertexts, legacy);
      await publishKey(directory, path, dbName, legacy ?? randomBytes(32));
      stored = await readStoredKey(path, dbName);
      if (!stored) throw new ApiMasterKeyError("MASTER_KEY_ERROR");
    }
    if (legacy && !timingSafeEqual(stored, legacy)) throw new ApiMasterKeyError("DECRYPTION_ERROR");
    verifyCiphertexts(ciphertexts, stored);
    await syncDirectory(directory);
    await syncDirectory(root);
    return stored;
  } catch (error) {
    throw error instanceof ApiMasterKeyError ? error : new ApiMasterKeyError("MASTER_KEY_ERROR");
  }
}

type KeyState = Buffer | ApiCredentialError;
const registry = globalThis as typeof globalThis & { __tdkonApiMasterKey?: Promise<KeyState> };

export async function initializeApiMasterKey(readCredentials: Parameters<typeof loadApiMasterKey>[1]) {
  registry.__tdkonApiMasterKey ??= loadApiMasterKey(process.env, readCredentials).catch((error: ApiMasterKeyError) => {
    console.warn(`[api-security] ${error.reason}`);
    return error.reason;
  });
  await registry.__tdkonApiMasterKey;
}

export async function getApiMasterKey() {
  const initialized = await registry.__tdkonApiMasterKey;
  if (Buffer.isBuffer(initialized)) return initialized;
  if (initialized) throw new ApiMasterKeyError(initialized);
  // Standalone consumers outside Next can still use explicit legacy configuration.
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    try { return readApiEncryptionKey(); } catch { /* Default to a safe error. */ }
  }
  throw new ApiMasterKeyError("MASTER_KEY_ERROR");
}
