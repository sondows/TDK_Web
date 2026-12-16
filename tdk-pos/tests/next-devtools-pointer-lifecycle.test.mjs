import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { patchBundle, patchSourceMap } from "../scripts/patch-next-devtools-pointer-lifecycle.mjs";

const bundlePath = new URL("../node_modules/next/dist/compiled/next-devtools/index.js", import.meta.url);
const sourceMapPath = new URL("../node_modules/next/dist/compiled/next-devtools/index.js.map", import.meta.url);

test("Next devtools patch applies idempotently and guards capture release", async () => {
  const bundle = await readFile(bundlePath, "utf8");
  const patched = patchBundle(bundle);
  assert.equal(patched, bundle);
  assert.match(patched, /hasPointerCapture\(r\.current\.pointerId\)/);
  assert.match(patched, /safeReleasePointerCapture\(t\.current,r\.current\.pointerId\)/);
  assert.match(patched, /error\.name==="NotFoundError"/);
});

test("Next devtools patch binds drag to one pointer and cleans every termination path", async () => {
  const bundle = await readFile(bundlePath, "utf8");
  const sourceMap = await readFile(sourceMapPath, "utf8");
  const patched = patchBundle(bundle);
  const patchedMap = JSON.parse(patchSourceMap(sourceMap));
  const sourceIndex = patchedMap.sources.findIndex((source) => source.endsWith("/dev-tools-indicator/draggable.tsx"));
  assert.notEqual(sourceIndex, -1);

  assert.match(patched, /pointerId:a\.pointerId/);
  assert.match(patched, /r\.current\.pointerId!==n\.pointerId/);
  assert.match(patched, /addEventListener\("pointercancel",p\)/);
  assert.match(patched, /addEventListener\("lostpointercapture",p\)/);
  assert.match(patched, /return\(\)=>l\(\)/);
  assert.match(patchedMap.sourcesContent[sourceIndex], /return cancel/);
  assert.match(patchedMap.sourcesContent[sourceIndex], /window\.removeEventListener\('pointercancel', onPointerUp\)/);
  assert.match(patchedMap.sourcesContent[sourceIndex], /window\.removeEventListener\('lostpointercapture', onPointerUp\)/);
});
