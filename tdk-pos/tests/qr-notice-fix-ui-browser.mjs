import assert from "node:assert/strict";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { build } from "esbuild";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

const entry = `import React from 'react'; import {createRoot} from 'react-dom/client';
import Manager from './src/app/admin/qr/title/QrContentAreaManager';
import AiDisplayControl from './src/app/admin/qr/title/QrHistoryAiDisplayControl';
window.fetch=async(input,options)=>String(input).includes('/qr-title/screens/')?Response.json({success:true,aiDisplay:JSON.parse(options.body).aiDisplay}):Response.json({success:true,notices:[]});
window.previewUpdates=0;
createRoot(document.getElementById('root')).render(<><Manager screen="order_history" position="top" initialItems={[]} initialWebtoons={[]} initialError={location.search ? '안내 콘텐츠를 불러오지 못했습니다.' : ''} onItemsChange={()=>window.previewUpdates++} /><AiDisplayControl initialValue={true} screenId="order_history" availabilityMessage="현재 고객 화면 미표시 (주문 AI 서비스 미준비, 예산 집행 미준비)" /></>);`;
const bundle = await build({ stdin: { contents: entry, loader: "tsx", resolveDir: process.cwd() }, bundle: true, write: false,
  platform: "browser", format: "iife", jsx: "automatic", tsconfig: resolve("tsconfig.json"),
  define: { "process.env.NODE_ENV": '"production"' }, plugins: [{ name: "image", setup(builder) {
    builder.onResolve({ filter: /^next\/image$/ }, () => ({ path: "image", namespace: "stub" }));
    builder.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ loader: "tsx", resolveDir: process.cwd(), contents: "import React from 'react'; export default function Image({unoptimized,...props}) { return <img {...props}/> }" }));
  } }] });
const server = createServer((request, response) => {
  if (request.url === "/fixture.js") { response.setHeader("Content-Type", "text/javascript"); response.end(bundle.outputFiles[0].text); }
  else { response.setHeader("Content-Type", "text/html"); response.end('<!doctype html><meta charset="utf-8"><div id="root"></div><script src="/fixture.js"></script>'); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = new URL(`http://127.0.0.1:${server.address().port}`);
try {
  await withPromotionChrome({ base, cookie: "fixture=1" }, async ({ navigate, wait, evaluate }) => {
    await navigate("/?failed=1");
    await wait("!!document.querySelector('[role=alert]')", "load error rendered");
    assert.equal(await evaluate("document.body.innerText.includes('등록된 안내 콘텐츠가 없습니다.')"), false);
    assert.equal(await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('+ 등록')).disabled"), true);
    assert.equal(await evaluate("[...document.querySelectorAll('button')].some(b=>b.textContent==='새로고침')"), true);
    assert.equal(await evaluate("window.previewUpdates"), 0);
    await navigate("/");
    await wait("document.body.innerText.includes('등록된 안내 콘텐츠가 없습니다.')", "valid empty list rendered");
    assert.equal(await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('+ 등록')).disabled"), false);
    console.log("PASS load error stays distinct from empty list and blocks registration; valid empty list remains usable");
    const toggle = `document.querySelector('button[aria-label="AI 도우미 표시"]')`;
    await wait(`document.body.innerText.includes('예산 집행 미준비') && ${toggle}?.getAttribute('aria-checked')==='true'`, "runtime reason shown while display ON");
    await evaluate(`${toggle}.click()`);
    await wait(`${toggle}?.getAttribute('aria-checked')==='false' && !document.body.innerText.includes('예산 집행 미준비')`, "AI display OFF saved");
    await evaluate(`${toggle}.click()`);
    await wait(`${toggle}?.getAttribute('aria-checked')==='true' && document.body.innerText.includes('예산 집행 미준비')`, "AI display ON saved and reason restored");
    console.log("PASS synthetic ADM AI display control ON/OFF and availability message");
  });
} finally { await new Promise(done => server.close(done)); }
