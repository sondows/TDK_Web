type StoredQrAuthAttempt = {
  requestId: string;
  cartSnapshot: string;
  attemptId?: string;
  requestExpiresAtMs?: number;
  codeExpiresAtMs?: number | null;
  serverNowMs?: number;
  verified?: boolean;
};

type QrAuthStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function createQrAuthRequestStorage(getStorage: () => QrAuthStorage = () => globalThis.localStorage) {
  const memory = new Map<string, StoredQrAuthAttempt | null>();
  const unsaved = new Set<string>();

  function read(key: string): StoredQrAuthAttempt | null {
    if (!unsaved.has(key)) {
      try {
        const value = JSON.parse(getStorage().getItem(key) ?? "null") as StoredQrAuthAttempt | null;
        memory.set(key, value);
        return value;
      } catch { /* Use the last value retained by this page. */ }
    }
    return memory.get(key) ?? null;
  }

  function write(key: string, value: StoredQrAuthAttempt | null) {
    memory.set(key, value);
    try {
      const storage = getStorage();
      if (value) storage.setItem(key, JSON.stringify(value));
      else storage.removeItem(key);
      unsaved.delete(key);
    } catch {
      // Keep in-page retries on the same request ID if persistence is unavailable.
      unsaved.add(key);
    }
  }

  return { read, write };
}
