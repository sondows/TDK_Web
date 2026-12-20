import assert from "node:assert/strict";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { build } from "esbuild";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

// Actual React component and scoped CSS with synthetic persistence and the real validation/calculation functions.
const entry = `import React from 'react'; import {createRoot} from 'react-dom/client';
import Promotions from './src/app/admin/menus/promotions/PromotionsClient';
import {parsePromotionInput,promotionAvailability} from './src/lib/promotion-admin-model';
import {calculatePromotion} from './src/lib/promotion-engine';
const menus=[{id:1,name:'행사 메뉴',price:1300,active:true},{id:2,name:'김치찌개',price:9000,active:true},{id:3,name:'미사용 메뉴',price:2000,active:false},{id:4,name:'가격 변경 메뉴',price:500,active:true},{id:10,name:'도시락김',price:1000,active:true}];
const base={id:1,menuId:1,menuName:menus[0].name,menuPrice:1300,menuActive:true,name:'기존 2+1 행사',kind:'N_PLUS_M',buyQuantity:2,rewardQuantity:1,enabled:true,startsAt:null,endsAt:null,revision:1,active:true,status:'ACTIVE'};
let items=[base,{...base,id:2,name:'예정된 정률 할인',menuId:2,menuName:'김치찌개',menuPrice:9000,kind:'PERCENT',value:10,startsAt:'2090-12-01T11:00:17+09:00',endsAt:null,active:false,status:'SCHEDULED'},
{...base,id:3,name:'종료된 정액 할인',kind:'AMOUNT',value:100,endsAt:'2020-12-01T10:00:00+09:00',active:false,status:'ENDED'},
{...base,id:4,name:'중지된 행사가',enabled:false,kind:'FIXED_PRICE',value:500,active:false,status:'DISABLED'},
{...base,id:5,name:'미사용 메뉴 행사',menuId:3,menuName:'미사용 메뉴',menuActive:false,active:false,status:'MENU_INACTIVE'},
{...base,id:6,name:'가격변경확인이필요한긴행사이름'.repeat(7),menuId:4,menuName:'가격 변경 메뉴',menuPrice:500,kind:'FIXED_PRICE',value:750,active:false,status:'PRICE_CHANGED'}];
window.fixtureCalls=[];
window.fetch=async(input,options)=>{const path=String(input),body=JSON.parse(options.body);window.fixtureCalls.push({path,body});
try {if(path.endsWith('/preview')) {const menu=menus.find(m=>m.id===body.promotion.menuId);if(!menu?.active)throw Error('사용 중인 메뉴를 선택해 주세요.');
const rule={...parsePromotionInput(body.promotion,menu.price),id:1,revision:1};
if(body.quantity===4)await new Promise(resolve=>setTimeout(resolve,800));
const now=new Date();const status=promotionAvailability(rule,menu,now);
const result=calculatePromotion({...rule,enabled:true,startsAt:null,endsAt:null},[{itemId:1,orderId:1,sessionId:1,menuId:rule.menuId,orderStatus:'ACCEPTED',itemType:'NORMAL',quantity:body.quantity,cancelledQuantity:0,unitPrice:menu.price}],1,now,0);
return Response.json({success:true,result,status});}
const id=Number(path.split('/').at(-1)),prior=items.find(item=>item.id===id);const data=prior&&Object.keys(body).length===2?{...prior,enabled:body.enabled}:body;
const menu=menus.find(m=>m.id===data.menuId);const rule={...parsePromotionInput(data,menu.price),id:prior?.id??100,revision:(prior?.revision??0)+1};
const status=promotionAvailability(rule,menu,new Date());const promotion={...rule,menuName:menu.name,menuPrice:menu.price,menuActive:menu.active,status,active:status==='ACTIVE',nameTranslations:data.nameTranslations??prior?.nameTranslations??{},nameTranslationsRevision:(prior?.nameTranslationsRevision??0)+1};
items=prior?items.map(item=>item.id===prior.id?promotion:item):[promotion,...items];return Response.json({success:true,promotion});
}catch(error){return Response.json({success:false,message:error.message},{status:400});}};
createRoot(document.getElementById('root')).render(<Promotions initialPromotions={items} menus={menus}/>);`;

const bundle = await build({
  stdin: { contents: entry, loader: "tsx", resolveDir: process.cwd() }, bundle: true, write: false, outdir: "fixture",
  platform: "browser", format: "iife", jsx: "automatic", tsconfig: resolve("tsconfig.json"), define: { "process.env.NODE_ENV": '"production"' },
});
const js = bundle.outputFiles.find(file => file.path.endsWith(".js"));
const css = bundle.outputFiles.find(file => file.path.endsWith(".css"));
assert.ok(js && css);
const server = createServer((request, response) => {
  if (request.url === "/fixture.js") { response.setHeader("Content-Type", "text/javascript"); response.end(js.text); }
  else if (request.url === "/fixture.css") { response.setHeader("Content-Type", "text/css"); response.end(css.text); }
  else response.end('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><style>*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;background:#f5f7f9}main{padding:24px 40px;margin-left:240px;min-width:0}button,input,select{font-family:inherit}@media(max-width:767px){main{margin:0;padding:12px}}</style><main id="root"></main><script src="/fixture.js"></script></html>');
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = new URL(`http://127.0.0.1:${server.address().port}`);

try {
  await withPromotionChrome({ base, cookie: "fixture=1", viewport: { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false } }, async ({ navigate, wait, evaluate, click, button, setViewport, screenshot }) => {
    const editor = `document.querySelector('section[aria-label="행사 설정"]')`;
    const field = label => `[...(${editor})?.querySelectorAll('label')??[]].find(e=>[...e.childNodes].some(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim()===${JSON.stringify(label)}))?.querySelector('input,select')`;
    const setField = (label, value) => evaluate(`(()=>{const e=${field(label)};const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
    const row = title => `[...document.querySelectorAll('tbody tr')].find(r=>r.cells[0]?.textContent===${JSON.stringify(title)})`;
    const expected = (gross, discount, final) => `document.querySelector('[data-preview="gross"]')?.textContent===${JSON.stringify(gross)}&&document.querySelector('[data-preview="discount"]')?.textContent===${JSON.stringify(discount)}&&document.querySelector('[data-preview="final"]')?.textContent===${JSON.stringify(final)}`;
    const input = label => `(${field(label)})`;
    const always = `${editor}.querySelector('input[type="radio"][name="promotion-period"]')`;
    const period = `${editor}.querySelectorAll('input[type="radio"][name="promotion-period"]')[1]`;
    const latestSave = `window.fixtureCalls.filter(r=>!r.path.endsWith('/preview')).at(-1).body`;
    const saveButton = label => button(label, editor);
    await navigate("/");
    await wait(`document.querySelectorAll('tbody tr').length===6`, "existing list");
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('thead th')].map(e=>e.textContent)`), ["행사 이름", "유형", "메뉴", "조건", "기간", "사용", "상태", "관리"]);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('tbody tr')].map(r=>r.cells[6].textContent)`), ["진행 중", "시작 예정", "종료", "사용 중지", "메뉴 사용 중지", "변경된 정상가 확인 필요"]);
    await screenshot(resolve(".codex-backups/promotion-adm-list-1440.png"));
    await setViewport({ width: 390, height: 1000, deviceScaleFactor: 1, mobile: true });
    await wait(`getComputedStyle(document.querySelector('tbody tr')).display==='grid'`, "mobile list cards");
    await screenshot(resolve(".codex-backups/promotion-adm-list-390.png"));
    await setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await click(button("행사 등록"));
    await wait(`!!(${field("행사 이름(한국어)")})`, "editor open");
    assert.deepEqual(await evaluate(`[...(${editor}).querySelectorAll('fieldset > section > h3')].map(e=>e.textContent)`), ["기본 정보", "할인 조건", "행사 기간", "할인 미리보기"]);
    assert.equal(await evaluate(`${always}.checked && ${input("시작일시")}.disabled && ${input("종료일시")}.disabled`), true);
    await setField("행사 이름(한국어)", "도시락김 테스트");
    await setField("적용 메뉴", "10");
    await click(`${editor}.querySelector('button[role="switch"][aria-label="행사 사용"]')`);
    await wait(expected("3,000원", "-1,000원", "2,000원"), "automatic 2+1 calculation");
    assert.ok(await evaluate(`(${editor}).textContent.includes('2+1 행사 / 3개 구매 시 1개 무료')`));
    const foreign = label => `${editor}.querySelector('input[aria-label="${label} 행사 이름"]')`;
    const paste = async text => evaluate(`(()=>{const e=document.querySelector('dialog[open] textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,${JSON.stringify(text)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const importName = button("행사이름 불러오기", editor);
    const importDialog = `document.querySelector('dialog[open]')`;
    await click(importName);
    await wait(`!!(${importDialog})`, "name import dialog");
    for (const invalid of ["en\n\nja\n\nzh-CN", "en\n\nja\n\nzh-CN\n\nzh-TW\n\nextra", "en\n\n\nzh-CN\n\nzh-TW"]) {
      await paste(invalid);
      await click(button("적용", importDialog));
      await wait(`!!(${importDialog})?.querySelector('[role="alert"]')`, "invalid import rejected");
      assert.equal(await evaluate(`${foreign("영어")}.value`), "");
    }
    await paste("Buy 2, Get 1 Free\n\n2個購入で1個無料\n\n买二送一\n\n買二送一");
    await click(button("적용", importDialog));
    await wait(`!(${importDialog}) && ${foreign("중국어 번체")}.value==='買二送一'`, "four names imported");
    assert.equal(await evaluate(`window.fixtureCalls.some(r=>!r.path.endsWith('/preview'))`), false, "import does not save");
    await click(importName);
    await paste("New promotion\n\n新しいキャンペーン\n\n新活动\n\n新活動");
    await click(button("적용", importDialog));
    await wait(`!!(${button("덮어쓰기", importDialog)})`, "overwrite confirmation");
    assert.equal(await evaluate(`${foreign("영어")}.value`), "Buy 2, Get 1 Free");
    await click(button("덮어쓰기", importDialog));
    await wait(`!(${importDialog}) && ${foreign("영어")}.value==='New promotion'`, "confirmed overwrite");
    assert.equal(await evaluate(expected("3,000원", "-1,000원", "2,000원")), true);
    await setField("미리보기 주문 수량", "4");
    await wait(`window.fixtureCalls.some(r=>r.path.endsWith('/preview')&&r.body.quantity===4)`, "delayed preview begins");
    await setField("미리보기 주문 수량", "6");
    await wait(expected("6,000원", "-2,000원", "4,000원"), "latest preview wins");
    await new Promise(done => setTimeout(done, 900));
    assert.equal(await evaluate(expected("6,000원", "-2,000원", "4,000원")), true);
    await setField("미리보기 주문 수량", "3");
    for (const [kind, label, value, discount, final] of [["AMOUNT", "개당 할인 금액 (원)", "100", "-300원", "2,700원"], ["PERCENT", "할인율 (%)", "25", "-750원", "2,250원"], ["FIXED_PRICE", "행사가 (원)", "700", "-900원", "2,100원"]]) {
      await setField("행사 유형", kind);
      await wait(`!!${input(label)}`, `${kind} field`);
      await setField(label, value);
      await wait(expected("3,000원", discount, final), `${kind} auto calculation`);
    }
    await setField("행사 유형", "N_PLUS_M");
    await wait(expected("3,000원", "-1,000원", "2,000원"), "restore quantity promotion");
    for (const width of [1440, 1024, 768, 430, 390, 360]) {
      await setViewport({ width, height: 1000, deviceScaleFactor: 1, mobile: width <= 430 });
      const geometry = await evaluate(`(()=>{const e=${editor},page=document.querySelector('h1').parentElement.parentElement,fields=['구매 수량 N','할인 수량 M','미리보기 주문 수량'].map(label=>[...e.querySelectorAll('label')].find(l=>l.firstChild?.textContent.trim()===label).querySelector('input').getBoundingClientRect().width);return {page:page.clientWidth,scroll:page.scrollWidth,document:document.documentElement.scrollWidth,viewport:innerWidth,editor:e.getBoundingClientRect().width,fields,dates:[...e.querySelectorAll('input[type=datetime-local]')].map(x=>x.getBoundingClientRect().width),row:getComputedStyle(document.querySelector('tbody tr')).display}})()`);
      assert.ok(geometry.editor <= 1100 && geometry.scroll <= geometry.page + 1 && geometry.document <= geometry.viewport + 1, JSON.stringify(geometry));
      assert.ok(geometry.fields.every(size => size >= 80 && size <= 120));
      assert.ok(geometry.dates.every(size => size <= 280));
      assert.equal(geometry.row, width === 1440 ? "table-row" : "grid");
      const foreignGeometry = await evaluate(`(()=>{const en=${foreign("영어")}.getBoundingClientRect(),ja=${foreign("일본어")}.getBoundingClientRect();return {columns:Math.abs(en.top-ja.top)<1?2:1,width:en.width}})()`);
      assert.equal(foreignGeometry.columns, geometry.page > 630 ? 2 : 1);
      assert.ok(foreignGeometry.width <= 350 && foreignGeometry.width >= 280);
      console.log(`PASS layout ${width}px`, JSON.stringify(geometry));
      if (width === 1440 || width === 390) {
        await evaluate(`(${editor}).scrollIntoView({block:'start'})`);
        await screenshot(resolve(`.codex-backups/promotion-adm-layout-${width}.png`));
      }
    }
    await click(saveButton("등록"));
    await wait(`!!(${row("도시락김 테스트")}) && !(${editor})`, "create always promotion");
    assert.equal(await evaluate(`${latestSave}.startsAt===null && ${latestSave}.endsAt===null && ${latestSave}.enabled===true`), true);
    assert.deepEqual(await evaluate(`${latestSave}.nameTranslations`), { en: "New promotion", ja: "新しいキャンペーン", "zh-CN": "新活动", "zh-TW": "新活動" });
    await click(button("수정", row("도시락김 테스트")));
    assert.equal(await evaluate(`${foreign("영어")}.value`), "New promotion");
    await click(period);
    await setField("시작일시", "2090-12-01T11:00:17");
    await setField("종료일시", "2090-12-31T21:00:19");
    await setField("구매 수량 N", "3");
    await click(saveButton("저장"));
    await wait(`(${row("도시락김 테스트")})?.cells[3].textContent==='3+1' && (${row("도시락김 테스트")})?.cells[6].textContent==='시작 예정'`, "dated edit saved");
    assert.equal(await evaluate(`${latestSave}.startsAt==='2090-12-01T11:00:17+09:00' && ${latestSave}.endsAt==='2090-12-31T21:00:19+09:00'`), true);
    await click(button("수정", row("도시락김 테스트")));
    assert.equal(await evaluate(`${period}.checked && ${input("시작일시")}.value==='2090-12-01T11:00:17'`), true);
    await click(always);
    assert.equal(await evaluate(`${input("시작일시")}.disabled && ${input("시작일시")}.value===''`), true);
    await click(period);
    assert.equal(await evaluate(`${input("시작일시")}.value==='2090-12-01T11:00:17'`), true);
    await click(always);
    await click(saveButton("저장"));
    await wait(`(${row("도시락김 테스트")})?.cells[4].textContent==='상시'`, "convert period to always");
    await click(`(${row("도시락김 테스트")}).querySelector('button[role="switch"]')`);
    await wait(`(${row("도시락김 테스트")})?.cells[6].textContent==='사용 중지'`, "list switch OFF");
    await click(button("재개", row("도시락김 테스트")));
    await wait(`(${row("도시락김 테스트")})?.cells[6].textContent==='진행 중'`, "restart promotion");
    await click(button("중지", row("도시락김 테스트")));
    await wait(`(${row("도시락김 테스트")})?.cells[6].textContent==='사용 중지'`, "stop promotion");
    await click(button("수정", row("예정된 정률 할인")));
    assert.equal(await evaluate(`${period}.checked && ${input("종료일시")}.value==='' && !${input("시작일시")}.disabled`), true);
    await click(saveButton("닫기"));
    console.log("PASS actual component: four discount types, async stale response, create/edit, always/dated and open-ended period, toggles and responsive layout");
  });
} finally { await new Promise(done => server.close(done)); }
