/* The /tdktv/ scope serves only TV pages and their static files. */
const cacheName = "tdkon-tv-shell-v1";

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

async function offlineFallback(request, key, isPage, canonicalRedirect) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6_000);
  try {
    const response = await fetch(request, { signal: controller.signal });
    if (response.ok || (isPage && response.status < 500)) return response;
    const cached = await caches.match(key, { cacheName, ignoreVary: isPage });
    return cached && canonicalRedirect ? Response.redirect(canonicalRedirect, 307) : cached || response;
  } catch {
    const cached = await caches.match(key, { cacheName, ignoreVary: isPage });
    return cached && canonicalRedirect ? Response.redirect(canonicalRedirect, 307) : cached || Response.error();
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    const path = url.pathname.toLowerCase();
    const legacy = /^\/tdktv\/menu-0([1-4])$/.exec(path);
    const canonical = path === "/tdktv/ad-01" ? "/tdktv/dp1" : legacy ? `/tdktv/dp${Number(legacy[1]) + 1}` : path;
    if (/^\/tdktv\/dp[1-5]$/.test(canonical)) {
      const redirect = canonical === url.pathname ? undefined : new URL(canonical, url.origin).href;
      event.respondWith(offlineFallback(request, canonical, true, redirect));
    }
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(offlineFallback(request, request.url, false));
  }
});
