import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

// Browser component test: only the transport and unrelated child screens are substituted.
const entry = `import React from 'react';
import { createRoot } from 'react-dom/client';
import HosHome from './src/app/hos/HosHome';
createRoot(document.getElementById('root')).render(React.createElement(HosHome, {staffLoginId:'test', idleResetSeconds:0}));`;
const bundled = await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: "jsx" }, bundle: true, write: false,
  platform: "browser", format: "iife", jsx: "automatic", alias: { "@": `${process.cwd()}/src` }, plugins: [{ name: "screen-stubs", setup(b) {
    b.onResolve({ filter: /^(next\/navigation|\.\/HosTableCanvas|\.\/HosQrPendingOrders|@\/lib\/use-tv-qr-auth-code)$/ }, args => ({ path: args.path, namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, args => ({ loader: "jsx", resolveDir: process.cwd(), contents: args.path === "next/navigation"
      ? "export const useRouter=()=>({refresh(){}})"
      : args.path.includes("use-tv") ? "export const useTvQrAuthCode=()=>null"
        : args.path.includes("HosTableCanvas") ? "import React from 'react'; export default ({tables,onSelect})=><button onClick={()=>onSelect(tables[0])}>테이블 열기</button>"
          : "export default ()=>null" }));
  } }] });
const script = bundled.outputFiles[0].text;
const css = (await postcss([tailwind()]).process(await readFile("src/app/globals.css", "utf8"), { from: "src/app/globals.css" })).css;
const mock = `window.fixture={snapshot:'a'.repeat(64), posts:[], writes:[], status:200, pending:false, released:null, order:true, tableNo:'10'};
window.fetch=async (url,init={})=>{
  const f=window.fixture, path=String(url);
  if(init.method && init.method !== 'GET') f.writes.push(path);
  if(path.includes('cancel-all-orders')) { f.posts.push(JSON.parse(init.body)); if(f.pending) await new Promise(r=>f.released=r); return Response.json(f.status===200?{success:true}:{success:false,message:'결제된 주문은 취소할 수 없습니다.'},{status:f.status}); }
  if(path==='/api/hos/tables') return Response.json({tables:[{tableId:1,tableNo:'10',isMergedSource:false,mergedSourceTableNos:[]} ]});
  if(path==='/api/hos/tables/1') return Response.json({table:{tableId:1,tableNo:f.tableNo,tableName:null},session:{sessionId:12,relatedSessionIds:[12],customerId:null,customerName:null,personCount:0,babyCount:0},orders:f.order?[{orderId:5,status:'OPEN',orderedAt:'',totalAmount:'1000',items:[{orderItemId:8,menuId:1,parentOrderItemId:null,itemType:'NORMAL',itemName:'테스트 메뉴',qty:1,unitPrice:'1000',totalAmount:'1000',effectiveQty:1,cancelledQty:0,status:'ACTIVE',options:[]}]}]:[],promotionDiscount:0,orderSnapshot:f.snapshot});
  if(path==='/api/hos/menu-catalog') return Response.json({menus:[{menuId:1,categoryId:1,name:'테스트 메뉴',price:'1000',categoryName:'테스트'}],categories:[{categoryId:1,name:'테스트',tabColor:null}],modifiers:[],components:[]});
  return Response.json({});
};`;
const server = createServer((req, res) => { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.end(`<meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${mock}</script><script>${script}</script>`); });
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = new URL(`http://127.0.0.1:${server.address().port}`);
try {
  await withPromotionChrome({ base, cookie: "test=1", viewport: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true } }, async ({ navigate, wait, click, button, evaluate, setViewport, screenshot }) => {
    await navigate("/");
    await wait(`!!(${button("테이블 열기")})`, "test table");
    await click(button("테이블 열기"));
    await wait("!!document.querySelector('[aria-label=주문취소]')", "detail");
    const baseline = await evaluate(`(() => { const group=document.querySelector('header.sticky .items-baseline'), [label,number]=group.children; return {align:getComputedStyle(group).alignItems,labelSize:getComputedStyle(label).fontSize,numberSize:getComputedStyle(number).fontSize}; })()`);
    assert.equal(baseline.align, "baseline"); assert.equal(baseline.labelSize, "12px"); assert.equal(baseline.numberSize, "24px");
    await screenshot("tests/.hos-baseline-preview.png");
    for (const tableNo of ["1", "100"]) {
      await evaluate(`fixture.tableNo=${JSON.stringify(tableNo)}`);
      await click("document.querySelector('[aria-label=\"테이블 배치로 돌아가기\"]')");
      await wait(`!!(${button("테이블 열기")})`, `table ${tableNo} home`);
      await click(button("테이블 열기"));
      await wait("!!document.querySelector('[aria-label=주문취소]')", `table ${tableNo} detail`);
      const bounds = await evaluate(`(() => { const group=document.querySelector('header.sticky .items-baseline'); return {align:getComputedStyle(group).alignItems,overflow:document.documentElement.scrollWidth>innerWidth}; })()`);
      assert.equal(bounds.align, "baseline", `baseline for ${tableNo}`);
      assert.equal(bounds.overflow, false);
    }
    const nav = "document.querySelector('nav[aria-label=\"주문 작업\"]')";
    const layout = await evaluate(`(() => { const n=${nav}, buttons=[...n.querySelectorAll('button')], rects=buttons.map(b=>b.getBoundingClientRect()); return { labels:buttons.map(b=>b.textContent.trim()), widths:rects.map(r=>r.width), within:rects.every(r=>r.left>=0&&r.right<=innerWidth), overflow:document.documentElement.scrollWidth>innerWidth }; })()`);
    assert.deepEqual(layout.labels, ["홈", "주문추가", "주문취소", "고객", "인원"]);
    assert.ok(Math.max(...layout.widths) - Math.min(...layout.widths) < 1);
    assert.equal(layout.within, true); assert.equal(layout.overflow, false);
    await setViewport({ width: 320, height: 700, deviceScaleFactor: 1, mobile: true });
    const narrow = await evaluate(`(() => { const rects=[...${nav}.querySelectorAll('button')].map(b=>b.getBoundingClientRect()); return { widths:rects.map(r=>r.width), within:rects.every(r=>r.left>=0&&r.right<=innerWidth), overflow:document.documentElement.scrollWidth>innerWidth }; })()`);
    assert.ok(Math.max(...narrow.widths) - Math.min(...narrow.widths) < 1);
    assert.equal(narrow.within, true); assert.equal(narrow.overflow, false);
    await setViewport({ width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await click(`${nav}.querySelector('[aria-label="홈"]')`);
    await wait(`!!(${button("테이블 열기")})`, "home navigation");
    await click(button("테이블 열기"));
    await wait("!!document.querySelector('[aria-label=주문취소]')", "detail after home");
    await click("document.querySelector('[aria-label=\"테이블 배치로 돌아가기\"]')");
    await wait(`!!(${button("테이블 열기")})`, "header back");
    await click(button("테이블 열기"));
    await wait("!!document.querySelector('[aria-label=주문취소]')", "detail after header back");
    await click("document.querySelector('[aria-label=\"고객 선택\"]')");
    await wait("!!document.querySelector('section[aria-label=\"고객 선택\"]')", "customer panel");
    await click("document.querySelector('[aria-label=\"패널 닫기\"]')");
    await wait("!document.querySelector('section[aria-label=\"고객 선택\"]')", "customer panel closed");
    await click("document.querySelector('[aria-label=\"인원 관리\"]')");
    await wait("!!document.querySelector('section[aria-label=\"인원 관리\"]')", "people panel");
    await click("document.querySelector('[aria-label=\"패널 닫기\"]')");
    await wait("!document.querySelector('section[aria-label=\"인원 관리\"]')", "people panel closed");
    await click("document.querySelector('[aria-label=주문추가]')");
    await wait("!!document.querySelector('[aria-label=\"주문하기 화면으로 돌아가기\"]')", "order menu");
    await click("document.querySelector('[aria-label=\"테스트 메뉴 장바구니에 1개 추가\"]')");
    await click("document.querySelector('[aria-label=\"주문하기 화면으로 돌아가기\"]')");
    await wait("!!document.querySelector('[aria-label=주문취소]')", "detail after order menu");
    await click(`${nav}.querySelector('[aria-label="홈"]')`);
    await wait("document.body.textContent.includes('장바구니를 비울까요?')", "unsaved cart confirmation");
    await click(button("계속 주문"));
    assert.equal(await evaluate("!!document.querySelector('[aria-label=주문취소]')"), true);
    await click(`${nav}.querySelector('[aria-label="홈"]')`);
    await wait("document.body.textContent.includes('장바구니를 비울까요?')", "repeat cart confirmation");
    await click(button("비우고 나가기"));
    await wait(`!!(${button("테이블 열기")})`, "home after discarding cart");
    assert.equal(await evaluate("fixture.writes.length"), 0);
    await click(button("테이블 열기"));
    await wait("!!document.querySelector('[aria-label=주문취소]')", "detail after cart navigation");
    await click("document.querySelector('[aria-label=주문취소]')");
    await click("document.querySelector('[aria-label$=\"남길 수량 감소\"]')");
    await wait("!!document.querySelector('[aria-label=\"취소 적용\"]')", "pending cancellation");
    await click(`${nav}.querySelector('[aria-label="홈"]')`);
    await wait(`!!(${button("테이블 열기")})`, "home with pending cancellation");
    assert.equal(await evaluate("fixture.posts.length"), 0);
    await click(button("테이블 열기"));
    await wait("!!document.querySelector('[aria-label=\"취소 적용\"]')", "pending cancellation retained");
    await click(button("변경 철회"));
    assert.equal(await evaluate("!!document.querySelector('[aria-label=\"전체 주문취소\"]')"), false);
    await click("document.querySelector('[aria-label=주문취소]')");
    await wait("!!document.querySelector('[aria-label=\"전체 주문취소\"]')", "header trash");
    await click("document.querySelector('[aria-label=\"전체 주문취소\"]')");
    await wait("document.querySelector('[role=alertdialog] h2')?.textContent.includes('번 테이블')", "confirmation");
    await click(button("돌아가기"));
    assert.equal(await evaluate("fixture.posts.length"), 0);
    await click("document.querySelector('[aria-label=\"전체 주문취소\"]')");
    await evaluate("fixture.snapshot='b'.repeat(64); fixture.pending=true");
    await new Promise(resolve => setTimeout(resolve, 5500));
    await click(button("전체 취소"));
    await wait("fixture.posts.length===1", "one POST");
    await evaluate("document.querySelector('[role=alertdialog] button:last-child').click(); fixture.order=false; fixture.released() ");
    await wait("!document.querySelector('[role=alertdialog]')", "closed after success");
    assert.deepEqual(await evaluate("fixture.posts"), [{ sessionId: 12, orderSnapshot: "a".repeat(64) }]);
    await wait("document.body.textContent.includes('확정된 주문이 없습니다')", "server refreshed");
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
  });
  console.log("PASS HOS full cancellation component: confirmation, fixed snapshot, double click and refreshed result");
} finally { await new Promise(resolve => server.close(resolve)); }
