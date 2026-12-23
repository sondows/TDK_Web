import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { request } from "node:https";
import { basename, dirname, join, resolve } from "node:path";
import { build } from "esbuild";
import sharp from "sharp";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

const testOrigin = new URL(process.env.TDK_TEST_HTTPS_ORIGIN ?? "https://192.168.0.54:3000");
assert.equal(testOrigin.protocol, "https:");
const caPath = join(process.env.LOCALAPPDATA, "TDKON", "DevHttps", "root-ca.cer");
const ca = new X509Certificate(await readFile(caPath)).toString();
const health = await new Promise((resolveHealth, reject) => {
  const req = request(new URL("/api/db-test", testOrigin), { ca }, response => {
    let body = "";
    response.setEncoding("utf8").on("data", value => body += value).on("end", () => {
      try { resolveHealth(JSON.parse(body)); } catch (error) { reject(error); }
    });
  });
  req.on("error", reject).setTimeout(10_000, () => req.destroy(Error("TEST health timeout"))).end();
});
assert.equal(health.result?.[0]?.database_name, "TDK_POS_TEST");

const png = color => sharp({ create: { width: 40, height: 20, channels: 3, background: color } }).png().toBuffer();
const files = { first: await png("red"), second: await png("blue"), third: await png("green"), fourth: await png("gold") };
const imageRequests = new Map();
let generation = 1, revision = 0, online = true, corrupt = false, qr = 1, qrRequests = 0;

const compiledDirectory = process.env.TDK_TV_COMPILED_TEST_DIR;
let compiledApp, compiledHandler;
if (compiledDirectory) {
  assert.equal(dirname(compiledDirectory), dirname(process.cwd()));
  assert.match(basename(compiledDirectory), /^\.tdk-tv-test-build-[a-f0-9]{32}$/);
  assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
  globalThis.__tdkonMysqlPool = { getConnection: async () => ({
    query: async sql => [sql === "SELECT DATABASE() AS dbName" ? [{ dbName: "TDK_POS_TEST" }] : []], release() {},
  }) };
  globalThis.__tdkonQrCartRetentionStarted = true;
  globalThis.__tdkonKasiHolidaySyncStarted = true;
  await import("next/dist/server/node-environment-baseline.js");
  const { default: next } = await import("next");
  compiledApp = next({ dev: false, dir: compiledDirectory, hostname: "localhost" });
  await compiledApp.prepare();
  compiledHandler = compiledApp.getRequestHandler();
}

// The fixture uses the production player module with native images and its real service worker.
const playerBundle = compiledHandler ? null : (await build({
  stdin: { contents: `import React from 'react'; import { createRoot } from 'react-dom/client';
    import TvPlayer from './src/app/tdktv/[screenCode]/player';
    createRoot(document.getElementById('fixture')).render(<TvPlayer screenCode="DP1" />);`, loader: "tsx", resolveDir: process.cwd() },
  bundle: true, write: false, jsx: "automatic", platform: "browser", define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{ name: "fixture-image", setup(builder) {
    builder.onResolve({ filter: /^next\/image$/ }, () => ({ path: "fixture-image", namespace: "fixture" }));
    builder.onLoad({ filter: /./, namespace: "fixture" }, () => ({ loader: "jsx", resolveDir: process.cwd(), contents:
      "export default function Image({fill,unoptimized, ...props}) { return <img {...props} />; }" }));
  } }],
})).outputFiles[0].contents;
const workerScript = await readFile("public/tdktv/offline-worker.js");

function event(eventId, message) {
  return { eventId, eventName: message, message, positionX: 50, positionY: 50, widthPercent: 50,
    fontSize: 60, fontWeight: 400, textColor: "#ffffff", textAlign: "CENTER", lineHeight: 120,
    backgroundMode: "NONE", backgroundColor: "#000000", backgroundOpacity: 100, borderEnabled: false,
    borderColor: "#ffffff", borderWidth: 0, borderRadius: 0, animation: "NONE" };
}

function playlist() {
  const firstAsset = generation > 1 ? "third" : "first", secondAsset = generation > 2 ? "fourth" : "second";
  const images = [
    { id: 11, url: "/api/tdktv/images/11", assetVersion: firstAsset, version: `${firstAsset}:${revision}`,
      durationSeconds: 2, events: [event(1, generation > 1 ? "English updated" : revision ? "English settings updated" : "English menu")] },
    { id: 12, url: "/api/tdktv/images/12", assetVersion: secondAsset, version: secondAsset,
      durationSeconds: 2, events: [event(2, generation > 2 ? "中文更新" : "中文菜单")] },
  ];
  const version = `${generation}-${revision}`;
  return { code: "DP1", name: "Fixture TV", isActive: true, playbackEnabled: true, defaultDurationSeconds: 2,
    loopEnabled: true, fitMode: "CONTAIN", transitionEffect: "FADE", syncGroup: null, timeline: null,
    notice: null, images, version, imageVersion: version, playbackVersion: version };
}

const server = createServer((req, res) => {
  if (!online) { req.socket.destroy(); return; }
  const url = new URL(req.url, "http://127.0.0.1");
  const json = body => res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(body));
  if (url.pathname.toUpperCase() === "/API/TDKTV/DP1") { json(playlist()); return; }
  if (url.pathname === "/api/tdktv/qr-auth-code") {
    qrRequests++;
    const now = Date.now();
    json({ success: true, code: qr === 1 ? "43" : "87", stateVersion: String(qr), expiresAtMs: now + 3_000, serverNowMs: now });
    return;
  }
  if (url.pathname.startsWith("/api/tdktv/images/")) {
    const version = url.searchParams.get("v");
    imageRequests.set(version, (imageRequests.get(version) ?? 0) + 1);
    if (!files[version]) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" }).end(corrupt && version === "third" ? "broken" : files[version]);
    return;
  }
  if (url.pathname === "/tdktv/offline-worker.js") {
    res.writeHead(200, { "Content-Type": "application/javascript" }).end(workerScript);
  } else if (compiledHandler && (url.pathname === "/tdktv/dp1" || url.pathname.startsWith("/_next/static/"))) {
    void compiledHandler(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); });
  } else if (url.pathname === "/_next/static/fixture-player.js") {
    res.writeHead(200, { "Content-Type": "application/javascript" }).end(playerBundle);
  } else if (url.pathname === "/tdktv/dp1") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(
      '<!doctype html><html><body><div id="fixture"></div><script src="/_next/static/fixture-player.js"></script></body></html>');
  } else {
    res.writeHead(404).end();
  }
});

const listen = () => new Promise((resolveListen, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => resolveListen(new URL(`http://127.0.0.1:${server.address().port}`)));
});
const backup = resolve(".codex-backups");
await mkdir(backup, { recursive: true });
const profile = await mkdtemp(join(backup, "tdktv-chrome-"));
const visible = `Array.from(document.querySelectorAll("main img")).some(image => image.src.startsWith("blob:") && image.complete && image.naturalWidth > 0)`;
const label = text => `document.querySelector('main')?.innerText.includes(${JSON.stringify(text)})`;
const reconnect = `window.dispatchEvent(new Event("online"))`;
const asyncValue = async (send, expression) => {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  assert.equal(result.exceptionDetails, undefined);
  return result.result.value;
};
const shellReady = async send => {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (await asyncValue(send, `navigator.serviceWorker.controller && caches.open('tdkon-tv-shell-v1').then(cache=>cache.match(location.pathname)).then(Boolean)`)) return;
    await new Promise(resolveDelay => setTimeout(resolveDelay, 250));
  }
  throw Error("TV offline shell was not saved");
};

try {
  if (!compiledHandler) {
    await withPromotionChrome({ base: testOrigin }, async ({ navigate, wait, send }) => {
      for (const screen of ["dp1", "dp2", "dp3", "dp4", "dp5"]) {
        assert.equal((await navigate(`/tdktv/${screen}`)).errorText, undefined);
        await wait(visible, `real TEST ${screen.toUpperCase()} displays a downloaded image`);
      }
      await shellReady(send);
    });
    console.log("PASS real TEST HTTPS: existing DP1-DP5 images play from local blobs and the offline shell is prepared");
  }

  const base = await listen();
  await withPromotionChrome({ base, persistentProfile: profile }, async ({ navigate, wait, evaluate, send }) => {
    assert.equal((await navigate("/tdktv/dp1")).errorText, undefined);
    try { await wait(`${visible} && ${label("English menu")}`, "English fixture loads"); }
    catch (error) {
      const frame = await evaluate(`({ text: document.querySelector('main')?.innerText, images: [...document.images].map(image=>({type: image.src.split(':')[0], width:image.naturalWidth})) })`);
      throw new Error(`${error.message}: ${JSON.stringify({ frame, imageRequests: [...imageRequests] })}`);
    }
    await wait(`${visible} && ${label("中文菜单")}`, "Chinese fixture loads");
    await wait(`${visible} && ${label("English menu")}`, "TV list loops");
    assert.equal(imageRequests.get("first"), 1);
    assert.equal(imageRequests.get("second"), 1);
    const watch = `window.__blankFrames=0; window.__frameTimer=setInterval(()=>{if(!(${visible})) window.__blankFrames++},50)`;
    await evaluate(watch);
    revision = 1;
    await evaluate(reconnect);
    await wait(label("English settings updated"), "changed caption refreshes");
    assert.equal(imageRequests.get("first"), 1);
    assert.equal(imageRequests.get("second"), 1);

    generation = 2;
    corrupt = true;
    await evaluate(reconnect);
    await wait(`${visible} && ${label("中文菜单")}`, "old playlist survives invalid replacement");
    await new Promise(resolveDelay => setTimeout(resolveDelay, 1500));
    assert.equal(imageRequests.get("third"), 2);
    assert.equal(await evaluate(label("English updated")), false);
    assert.equal(await evaluate("window.__blankFrames"), 0);

    corrupt = false;
    await evaluate(reconnect);
    await wait(`${visible} && ${label("English updated")}`, "only replaced image is displayed");
    assert.equal(imageRequests.get("third"), 3);
    assert.equal(imageRequests.get("second"), 1);
    const stored = await asyncValue(send, `new Promise((resolve,reject)=>{const r=indexedDB.open('tdkon-tv-playback',1);r.onerror=reject;r.onsuccess=()=>{const db=r.result,t=db.transaction('screens'),g=t.objectStore('screens').get('DP1');g.onerror=reject;g.onsuccess=()=>resolve(g.result?.assets.map(a=>a[0]).sort());t.oncomplete=()=>db.close();}})`);
    assert.deepEqual(stored, ["11:third", "12:second"]);

    await wait('!!document.querySelector(\'[aria-label="인증번호 43"]\')', "online DP1 code displays");
    qr = 2;
    await wait('!!document.querySelector(\'[aria-label="인증번호 87"]\')', "online DP1 code refreshes");
    assert.ok(qrRequests >= 2);
    await shellReady(send);
    online = false;
    await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await wait(`${visible} && ${label("中文菜单")}`, "TV plays during network loss");
    await wait('!document.querySelector(\'[aria-label="인증번호 87"]\')', "offline QR code expires");
    assert.equal(await evaluate("window.__blankFrames"), 0);
    await evaluate("clearInterval(window.__frameTimer)");
  });
  console.log("PASS English/Chinese loop, no duplicate requests, changed asset only, invalid image keeps the previous screen, QR refresh and offline expiry");

  await rm(join(profile, "DevToolsActivePort"), { force: true });
  await withPromotionChrome({ base, persistentProfile: profile }, async ({ navigate, wait, evaluate }) => {
    assert.equal((await navigate("/tdktv/dp1")).errorText, undefined);
    await wait(`${visible} && ${label("English updated")}`, "offline document and saved images after Chrome restart");
    await wait(`${visible} && ${label("中文菜单")}`, "offline restart continues language playback");
    assert.equal(imageRequests.get("second"), 1);
    assert.equal(imageRequests.get("third"), 3);
    assert.equal(await evaluate('!!document.querySelector(\'[aria-label^="인증번호 "]\')'), false);

    generation = 3;
    online = true;
    await evaluate(reconnect);
    await wait(`${visible} && ${label("中文更新")}`, "network recovery applies the changed image");
    assert.equal(imageRequests.get("third"), 3);
    assert.equal(imageRequests.get("fourth"), 1);
  });
  console.log(`PASS ${compiledHandler ? "compiled Next.js page" : "player fixture"}: browser restart during disconnection, local playback, and changed-image-only network recovery`);
} finally {
  server.closeAllConnections();
  if (server.listening) await new Promise(resolveClose => server.close(resolveClose));
  assert.equal(dirname(profile), backup);
  await rm(profile, { recursive: true, force: true, maxRetries: 12, retryDelay: 500 });
  await compiledApp?.close();
}
