import { TV_IMAGE_LIMIT_BYTES } from "@/lib/tdktv-policy";

export type TvImageSource = { id: number; url: string; version: string; assetVersion?: string };
export type LocalTvImage<T> = T & { src: string };
type LocalAsset = { blob: Blob; src: string };
type TvSnapshot<T> = { playlist: T; offset: number; assets: Array<[string, Blob]> };

const databaseName = "tdkon-tv-playback";
const snapshotStore = "screens";

export function tvImageAssetKey(image: TvImageSource) {
  return `${image.id}:${image.assetVersion ?? image.version}`;
}

async function snapshotTransaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  if (typeof indexedDB === "undefined") throw new Error("TV local storage unavailable");
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    let timedOut = false;
    const timeout = window.setTimeout(() => { timedOut = true; reject(new Error("TV local storage unavailable")); }, 2_000);
    request.onupgradeneeded = () => request.result.createObjectStore(snapshotStore);
    request.onsuccess = () => {
      window.clearTimeout(timeout);
      if (timedOut) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => { window.clearTimeout(timeout); reject(request.error); };
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(snapshotStore, mode);
      const result = operation(transaction.objectStore(snapshotStore));
      transaction.oncomplete = () => resolve(result.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error("TV local storage unavailable"));
    });
  } finally {
    database.close();
  }
}

export async function readTvSnapshot<T>(screen: string): Promise<TvSnapshot<T> | undefined> {
  try { return await snapshotTransaction("readonly", store => store.get(screen)); }
  catch { return undefined; }
}

export async function fetchTvResource(url: string, signal: AbortSignal, timeout = 8_000) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  const timer = window.setTimeout(abort, timeout);
  try {
    const response = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!response.ok) throw new Error("TV resource unavailable");
    return await response.blob();
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

export function tvImageCanDisplay(src: string): Promise<boolean> {
  return new Promise(resolve => {
    const image = new window.Image();
    const check = () => finish(image.naturalWidth > 0 && image.naturalHeight > 0);
    const finish = (ready: boolean) => {
      window.clearTimeout(timer);
      image.onload = image.onerror = null;
      if (!ready) image.removeAttribute("src");
      resolve(ready);
    };
    const timer = window.setTimeout(() => finish(false), 4_000);
    image.onerror = () => finish(false);
    if (typeof image.decode !== "function") image.onload = check;
    image.src = src;
    if (typeof image.decode === "function") void image.decode().then(check, () => finish(false));
  });
}

export function createTvImageLibrary() {
  const assets = new Map<string, LocalAsset>();
  const failedUntil = new Map<string, number>();

  async function add(key: string, blob: Blob, signal: AbortSignal) {
    if (!/^image\/(?:jpeg|png|webp)$/i.test(blob.type) || !blob.size || blob.size > TV_IMAGE_LIMIT_BYTES) return;
    const src = URL.createObjectURL(blob);
    if (!await tvImageCanDisplay(src) || signal.aborted) { URL.revokeObjectURL(src); return; }
    assets.set(key, { blob, src });
  }

  async function load<T extends TvImageSource>(items: T[], signal: AbortSignal, stored?: Map<string, Blob>) {
    const prepare = async (item: T) => {
      const key = tvImageAssetKey(item);
      if (assets.has(key) || signal.aborted || (failedUntil.get(key) ?? 0) > Date.now()) return;
      if (stored) {
        const blob = stored.get(key);
        if (blob) await add(key, blob, signal);
        return;
      }
      const url = new URL(item.url, window.location.origin);
      if (url.origin !== window.location.origin || !/^\/api\/tdktv\/images\/[1-9]\d*$/.test(url.pathname)) return;
      if (item.assetVersion) url.searchParams.set("v", item.assetVersion);
      for (let attempt = 0; attempt < 2 && !signal.aborted; attempt++) {
        try { await add(key, await fetchTvResource(url.href, signal), signal); } catch { /* Retry once, then leave the current image in place. */ }
        if (assets.has(key)) return;
      }
      failedUntil.set(key, Date.now() + 60_000);
    };
    for (let start = 0; start < items.length && !signal.aborted; start += 3) {
      await Promise.all(items.slice(start, start + 3).map(prepare));
    }
    return items.flatMap(item => {
      const asset = assets.get(tvImageAssetKey(item));
      return asset ? [{ ...item, src: asset.src }] : [];
    });
  }

  async function save<T extends { images: TvImageSource[] }>(screen: string, playlist: T, offset: number) {
    const entries = playlist.images.flatMap(item => {
      const key = tvImageAssetKey(item), asset = assets.get(key);
      return asset ? [[key, asset.blob] as [string, Blob]] : [];
    });
    try { await snapshotTransaction("readwrite", store => store.put({ playlist, offset, assets: entries }, screen)); }
    catch { /* An unsuccessful transaction leaves the previous disk copy intact. */ }
  }

  function retain(keys: Set<string>) {
    for (const [key, asset] of assets) {
      if (keys.has(key)) continue;
      URL.revokeObjectURL(asset.src);
      assets.delete(key);
    }
    for (const key of failedUntil.keys()) if (!keys.has(key)) failedUntil.delete(key);
  }

  return { load, save, retain, retryOnReconnect: () => failedUntil.clear() };
}
