import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { inflateSync } from "node:zlib";
import { build } from "esbuild";
import QRCode from "qrcode";
import sharp from "sharp";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

// Actual React modal and print document, with isolated API data and a plain img
// replacing Next Image. No database, production tokens, or user data are used.
const value = "https://example.com/tdkqrs/23456789ABCDEFGH";
const png = await QRCode.toDataURL(value, { width: 1000, margin: 4, errorCorrectionLevel: "H" });
function pdfImagePositions(pdf) {
  const raw = pdf.toString("latin1");
  const marker = /stream\r?\n/g;
  const positions = [];
  while (marker.exec(raw) !== null) {
    const end = raw.indexOf("endstream", marker.lastIndex);
    try {
      const stream = inflateSync(pdf.subarray(marker.lastIndex, end)).toString("latin1");
      const image = stream.match(/([\d.]+) 0 0 -[\d.]+ ([\d.]+) ([\d.]+) cm\s+0 0 0 RG[\s\S]*?\/X\d+ Do/);
      if (image) positions.push({ x: Number(image[2]), y: Number(image[3]) });
    } catch { /* Binary image streams are not page drawing commands. */ }
  }
  return positions;
}
const entry = `
  import React from 'react'; import {createRoot} from 'react-dom/client';
  import Modal from './src/app/admin/qr-codes/QrCodeLabelPrintModal';
  const params = new URLSearchParams(location.search);
  const count = Number(params.get('count') || 1);
  const codes = Array.from({length: count}, (_, i) => ({qrCodeId:i+1, managementNumber:'Q-'+(i+1), tableNo:String(i+1), status:'IN_USE', targetType:'TABLE_ORDER', preparationTableNo:null, qrDataUrl:params.has('broken') ? 'data:image/png;base64,AAAA' : ${JSON.stringify(png)}}));
  const settings = {revision:0,format:'QR_ONLY',adjustments:{QR_ONLY:{xTenthMm:0,yTenthMm:0},TABLE_NO:{xTenthMm:0,yTenthMm:0}}};
  window.fetch = async () => {if(params.has('delay')) await new Promise(resolve => setTimeout(resolve, 1000)); return Response.json({success:true,codes,settings});};
  window.printCalls = 0; window.print = () => {window.printCalls++};
  localStorage.setItem('tdk:qr-label-size-mm:v1','40');
  createRoot(document.getElementById('root')).render(<Modal selectedCodes={codes} onClose={()=>{}} />);
`;
const bundle = await build({ stdin: { contents: entry, loader: "tsx", resolveDir: process.cwd() }, bundle: true, write: false,
  platform: "browser", format: "iife", jsx: "automatic", tsconfig: resolve("tsconfig.json"),
  define: { "process.env.NODE_ENV": '"production"' }, plugins: [{ name: "baseline", setup(b) {
    if (!process.argv.includes("--baseline")) return;
    b.onLoad({ filter: /Qr(?:CodeLabelPrintModal|LabelPrintDocument|LabelArtwork)\.tsx$/ }, args => ({
      loader: "tsx", resolveDir: resolve("src/app/admin/qr-codes"),
      contents: execFileSync("git", ["show", `HEAD:tdk-pos/src/app/admin/qr-codes/${args.path.split(/[\\/]/).at(-1)}`], { encoding: "utf8" }),
    }));
  } }, { name: "image", setup(b) {
    if (process.argv.includes("--real-image")) return;
    b.onResolve({ filter: /^next\/image$/ }, () => ({ path: "image", namespace: "fixture" }));
    b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ loader: "tsx", resolveDir: process.cwd(), contents: "import React from 'react'; export default function Image({unoptimized,...props}) {return <img {...props} />;}" }));
  } }] });
const cssFiles = (await readdir(".next/static/chunks").catch(() => [])).filter(name => name.endsWith(".css"));
const css = (await Promise.all(cssFiles.map(name => readFile(resolve(".next/static/chunks", name), "utf8")))).join("\n");
const posCss = await readFile("src/app/pos/CustomerBalanceDialog.module.css", "utf8");
assert.match(posCss, /:global\(body\) \*:not\(\.dialog\):not\(\.dialog \*\)/);
const fixturePosCss = posCss.replaceAll(":global(body)", "body").replaceAll(".dialog", ".fixture-pos-dialog");
let generatedPdf;
const server = createServer((req, res) => {
  if (req.url === "/fixture.js") { res.setHeader("content-type", "text/javascript"); res.end(bundle.outputFiles[0].text); }
  else if (req.url === "/fixture.css") { res.setHeader("content-type", "text/css"); res.end(css + "\n" + fixturePosCss); }
  else if (req.url === "/fixture.pdf" && generatedPdf) { res.setHeader("content-type", "application/pdf"); res.end(generatedPdf); }
  else { res.setHeader("content-type", "text/html"); res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script>'); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = new URL(`http://127.0.0.1:${server.address().port}`);
try {
  await withPromotionChrome({ base, cookie: "fixture=1" }, async ({ navigate, wait, evaluate, click, send }) => {
    await navigate("/?broken=1");
    await wait("document.querySelector('.qr-label-print-job img')?.complete", "failed image completion");
    await sleep(300);
    assert.match(await evaluate("document.querySelector('[role=alert]')?.textContent || ''"), /QR 이미지를 준비하지 못했습니다/);
    assert.equal(await evaluate("window.printCalls"), 0);
    await navigate("/?delay=1");
    await wait('document.querySelector(\'[role="dialog"]\') !== null', "delayed modal mounted");
    assert.equal(await evaluate("window.printCalls"), 0);
    assert.equal(await evaluate('[...document.querySelectorAll("button")].some(b => /장 인쇄$/.test(b.textContent.trim()) && !b.disabled)'), false);
    await wait('[...document.querySelectorAll("button")].some(b => b.textContent.trim() === "1장 인쇄" && !b.disabled)', "single delayed QR ready");
    await click('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="1장 인쇄")');
    await sleep(300);
    assert.equal(await evaluate("window.printCalls"), 0, "must wait for print-time recheck");
    await wait('window.printCalls === 1', "single print after delayed recheck");
    await navigate("/?count=2");
    await wait('[...document.querySelectorAll("button")].some(b => b.textContent.trim() === "2장 인쇄" && !b.disabled)', "images loaded");
    const result = await evaluate(`(() => {const imgs=[...document.querySelectorAll('.qr-label-print-job img')]; return {count:imgs.length,loaded:imgs.every(i=>i.complete&&i.naturalWidth>0), same:imgs.every(i=>i.src===document.querySelector('.qr-label-preview img').src)}})()`);
    assert.deepEqual(result, { count: 2, loaded: true, same: true });
    await send("Emulation.setEmulatedMedia", { media: "print" });
    const styles = await evaluate(`(() => {const i=document.querySelector('.qr-label-print-job img'); const p=i.parentElement;const s=getComputedStyle(i);const r=i.getBoundingClientRect();return {display:s.display,visibility:s.visibility,opacity:s.opacity,width:r.width,height:r.height,x:r.x,y:r.y,parent:getComputedStyle(p).display,ancestors:[...function*(e){for(;e;e=e.parentElement)yield e}(i)].every(e=>getComputedStyle(e).display!=='none')}})()`);
    assert.equal(styles.display, "block"); assert.equal(styles.visibility, "visible"); assert.equal(styles.parent, "flex");
    assert.equal(styles.opacity, "1"); assert.equal(styles.ancestors, true); assert.ok(Math.abs(styles.x) < 1 && Math.abs(styles.y) < 1);
    assert.ok(Math.abs(styles.width - 40 * 96 / 25.4) < 1); assert.equal(styles.width, styles.height);
    const screenshot = Buffer.from((await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 151, height: 151, scale: 1 } })).data, "base64");
    const { data: pixels, info } = await sharp(screenshot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let dark = 0;
    for (let i = 0; i < pixels.length; i += info.channels) if (pixels[i] < 64 && pixels[i+1] < 64 && pixels[i+2] < 64) dark++;
    assert.ok(dark > 1000, `print rendering must show QR pixels, got ${dark}`);
    const pdf = Buffer.from((await send("Page.printToPDF", { preferCSSPageSize: true, printBackground: true })).data, "base64");
    assert.ok(pdf.includes(Buffer.from("/Subtype /Image")), "PDF must embed an image");
    assert.equal((pdf.toString("latin1").match(/\/Type \/Page\b/g) || []).length, 2);
    await send("Emulation.setEmulatedMedia", { media: "screen" });
    const setRange = async (axis, value) => evaluate(`(() => {const e=document.querySelector('#qr-label-offset-${axis}'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e, '${value}'); e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const setSize = async value => evaluate(`(() => {const e=document.querySelector('[aria-label="QR 크기(mm)"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e, '${value}'); e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await setSize(35);
    const positions = [[0,0],[-1,0],[1,0],[0,-1],[0,1],[-1,0.5]];
    const pdfPositions = {};
    for (const [x,y] of positions) {
      await setRange('x', x); await setRange('y', y);
      await send("Emulation.setEmulatedMedia", { media: "print" });
      const rects = await evaluate(`(() => [...document.querySelectorAll('.qr-label-print-job-page')].map(page=>{const a=page.getBoundingClientRect(), b=page.querySelector('img').getBoundingClientRect();return {x:b.x-a.x,y:b.y-a.y}}))()`);
      const px = 96/25.4;
      for (const rect of rects) { assert.ok(Math.abs(rect.x - (2.5+x)*px)<0.15, JSON.stringify({x,y,rect})); assert.ok(Math.abs(rect.y - (2.5+y)*px)<0.15, JSON.stringify({x,y,rect})); }
      if ((x === 0 && y === 0) || (x === -1 && y === 0.5)) {
        const result = await send("Page.printToPDF", { preferCSSPageSize: true, printBackground: true });
        const buffer = Buffer.from(result.data, "base64");
        pdfPositions[x === 0 ? "center" : "offset"] = pdfImagePositions(buffer);
        await writeFile(resolve(`.codex-backups/qr-align-${x === 0 ? 'center' : 'offset'}.pdf`), buffer);
      }
      await send("Emulation.setEmulatedMedia", { media: "screen" });
      const previewTransform = await evaluate("getComputedStyle(document.querySelector('.qr-label-preview .qr-label-print-content')).transform");
      const [tx,ty] = previewTransform.match(/matrix\(([^)]+)\)/)[1].split(',').map(Number).slice(4);
      assert.ok(Math.abs(tx-x*px)<0.02 && Math.abs(ty-y*px)<0.02);
    }
    assert.equal(pdfPositions.center.length, 2); assert.equal(pdfPositions.offset.length, 2);
    for (let i=0;i<2;i++) {
      const mmPerUnit = 0.24 * 25.4 / 72;
      assert.ok(Math.abs((pdfPositions.offset[i].x-pdfPositions.center[i].x)*mmPerUnit+1)<0.02);
      assert.ok(Math.abs((pdfPositions.offset[i].y-pdfPositions.center[i].y)*mmPerUnit-0.5)<0.02);
    }
    await navigate('/?count=2');
    await wait('document.querySelector("#qr-label-offset-x")?.value === "-1" && document.querySelector("#qr-label-offset-y")?.value === "0.5"', 'offsets restored');
    await wait('[...document.querySelectorAll("button")].some(b => b.textContent.trim() === "2장 인쇄" && !b.disabled)', "restored images ready");
    assert.equal(await evaluate("document.body.innerText.includes('일부가 잘릴 수 있습니다')"), true);
    await evaluate('window.confirmCount=0; window.confirm=()=>{window.confirmCount++;return false}');
    await click('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="2장 인쇄")');
    assert.equal(await evaluate("window.confirmCount"), 1); assert.equal(await evaluate("window.printCalls"), 0);
    await evaluate('window.confirm=()=>true');
    await click('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="2장 인쇄")');
    await wait('window.printCalls === 1', 'confirmed clipping print');
    await evaluate("window.dispatchEvent(new Event('afterprint')); window.printCalls=0");
    await wait('[...document.querySelectorAll("button")].some(b => b.textContent.trim() === "2장 인쇄" && !b.disabled)', 'print dialog closed');
    await send("Emulation.setDeviceMetricsOverride", {width:360,height:800,deviceScaleFactor:1,mobile:true});
    assert.equal(await evaluate("document.querySelector('[role=dialog]').scrollWidth <= document.querySelector('[role=dialog]').clientWidth"), true);
    await send("Emulation.clearDeviceMetricsOverride");
    await click('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="위치 초기화")');
    assert.equal(await evaluate('document.querySelector("#qr-label-offset-x").value'), "0");
    assert.equal(await evaluate('document.querySelector("#qr-label-offset-y").value'), "0");
    assert.equal(await evaluate("document.body.innerText.includes('일부가 잘릴 수 있습니다')"), false);
    await setSize(38); await setRange('x', -1);
    assert.equal(await evaluate("document.body.innerText.includes('일부가 잘릴 수 있습니다')"), false);
    await setSize(40);
    assert.equal(await evaluate("document.body.innerText.includes('일부가 잘릴 수 있습니다')"), true);
    await setSize(35); await setRange('x', 3);
    assert.equal(await evaluate("document.body.innerText.includes('일부가 잘릴 수 있습니다')"), true);
    await evaluate("localStorage.setItem('tdk:qr-label-offset-x-mm:v1','3.5'); localStorage.setItem('tdk:qr-label-offset-y-mm:v1','0.25')");
    await navigate('/?count=2');
    await wait('[...document.querySelectorAll("button")].some(b => b.textContent.trim() === "2장 인쇄" && !b.disabled)', 'invalid stored values restored');
    assert.equal(await evaluate('document.querySelector("#qr-label-offset-x").value'), "0");
    assert.equal(await evaluate('document.querySelector("#qr-label-offset-y").value'), "0");
    await click('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="2장 인쇄")');
    await wait('window.printCalls === 1', "print request after recheck");
    assert.equal(await evaluate("document.querySelectorAll('.qr-label-print-job img').length"), 2);
    generatedPdf = pdf;
    await navigate("/fixture.pdf");
    await sleep(3000);
    const pdfView = Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64");
    await writeFile(resolve(".codex-backups/qr-print-fix3-pdf-view.png"), pdfView);
    console.log("PDF viewer:", await evaluate("({url:location.pathname,ready:document.readyState,title:document.title})"));
    const crop = await sharp(pdfView).extract({left:785,top:59,width:152,height:151}).resize(760,755, {kernel:"nearest"}).png().toBuffer();
    const pdfPixels = await sharp(crop).removeAlpha().raw().toBuffer({resolveWithObject:true});
    let pdfDark = 0;
    for (let i=0;i<pdfPixels.data.length;i+=pdfPixels.info.channels) if (pdfPixels.data[i]<64 && pdfPixels.data[i+1]<64 && pdfPixels.data[i+2]<64) pdfDark++;
    assert.ok(pdfDark > 25000, `PDF viewer page must contain dark QR pixels, got ${pdfDark}`);
    await navigate("/");
    await wait("document.readyState === 'complete'", "decoder page");
    const decoded = await send("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `(async()=>{
      if (!('BarcodeDetector' in window)) return {available:false};
      const img = new Image(); img.src = 'data:image/png;base64,${crop.toString("base64")}'; await img.decode();
      const matches = await new BarcodeDetector({formats:['qr_code']}).detect(img);
      return {available:true,match:matches.some(item=>item.rawValue===${JSON.stringify(value)})};
    })()` });
    assert.equal(decoded.exceptionDetails, undefined, "PDF QR decode must not error");
    if (decoded.result.value.available) assert.equal(decoded.result.value.match, true, "PDF-rendered QR must decode to original fixture value");
    console.log("PDF QR native decoder:", decoded.result.value.available ? "PASS" : "unavailable");
    console.log("PASS: broken image blocks print; two 40 mm QR images reach print DOM, print screenshot has dark pixels, and PDF has two pages with an image");
  });
} finally { await new Promise(done => server.close(done)); }
