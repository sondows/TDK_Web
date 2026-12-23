const cacheName = "tdkon-tv-shell-v1";
let prepared: { path: string; promise: Promise<void> } | undefined;

async function warmShell(path: string) {
  if (!window.isSecureContext || !("serviceWorker" in navigator) || !("caches" in window)) return;
  if (!/^\/tdktv\/dp[1-5]$/.test(path)) return;
  await navigator.serviceWorker.register("/tdktv/offline-worker.js", { scope: "/tdktv/", updateViaCache: "none" });
  void navigator.storage?.persist?.().catch(() => undefined);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  const options: RequestInit = { credentials: "omit", redirect: "error", signal: controller.signal };
  try {
    const page = await fetch(path, { ...options, cache: "no-store" });
    if (!page.ok || !page.headers.get("content-type")?.includes("text/html")) throw new Error("TV page unavailable");
    const offlineDocument = new DOMParser().parseFromString(await page.clone().text(), "text/html");
    const resources = new Set<string>();
    const add = (value: string) => {
      const url = new URL(value, window.location.origin);
      if (url.origin === window.location.origin && url.pathname.startsWith("/_next/static/")) resources.add(url.href);
    };
    offlineDocument.querySelectorAll("script[src],link[rel=stylesheet],link[as=script],link[as=style]").forEach(node => {
      const source = node.getAttribute("src") ?? node.getAttribute("href");
      if (source) add(source);
    });
    for (const entry of performance.getEntriesByType("resource")) add(entry.name);
    if (!resources.size) throw new Error("TV resources unavailable");
    const cache = await caches.open(cacheName);
    await Promise.all([...resources].map(async url => {
      if (await cache.match(url)) return;
      const response = await fetch(url, { ...options, cache: "force-cache" });
      if (!response.ok) throw new Error("TV resource unavailable");
      await cache.put(url, response);
    }));
    // Do not replace the previous offline document until its assets are all available.
    await cache.put(path, page);
  } finally {
    window.clearTimeout(timer);
  }
}

export function prepareTvOfflineShell() {
  const path = window.location.pathname;
  if (prepared?.path === path) return prepared.promise;
  const promise = warmShell(path).catch(() => { if (prepared?.promise === promise) prepared = undefined; });
  prepared = { path, promise };
  return promise;
}
