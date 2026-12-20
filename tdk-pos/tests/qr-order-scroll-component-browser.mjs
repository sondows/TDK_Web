import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { build } from "esbuild";
import sharp from "sharp";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

// Real client components with synthetic API responses; not an authenticated TEST QR.
const entry = `import React from 'react'; import {createRoot} from 'react-dom/client';
import Menu from './src/app/qr/QrMenuClient'; import Provider,{useQrCustomerLanguage} from './src/app/qr/QrCustomerLanguageProvider';
import History from './src/app/qrorder/QrOrderHistory'; import {shouldShowQrHomeAiAssistant} from './src/lib/qr-home-ai-visibility';
import {emptyQrPublicTitleSettings,defaultQrTitleScreenSettings} from './src/lib/qr-title-model';
if(location.search.includes('back')) {const original=performance.getEntriesByType.bind(performance);performance.getEntriesByType=type=>type==='navigation'?[{type:'back_forward'}]:original(type);}
const title={...emptyQrPublicTitleSettings(),photos:[{id:'fixture',imageUrl:'/fixture.svg',alt:'fixture'}],storeName:'TEST',screenSettings:defaultQrTitleScreenSettings('order')};
const availability={allowed:true,mode:'MANUAL',reason:null,message:null,timeRange:null,nextChangeAt:null};
const menus=Array.from({length:18},(_,i)=>({menuId:i+1,categoryId:i<9?1:2,name:'Menu '+i,price:'1000',imageUrl:null}));
const query=new URLSearchParams(location.search);
const nameTest=query.has('promotionNames');
const noticeTest=query.has('notices');
const businessTest=query.get('business');
if(businessTest){
  const times={open:'12:00',before:'08:00',break:'15:30',closed:'23:00',holiday:'12:00'};
  title.serverNow='2026-12-20T'+times[businessTest]+':00+09:00';
  title.weekly=Array.from({length:7},()=>({closed:false,openTime:'10:00',closeTime:'22:00',breakStart:'15:00',breakEnd:'17:00',allDay:false}));
  if(businessTest==='holiday')title.closedDates=[{id:'fixture',startDate:'2026-12-20',endDate:'2026-12-20',reason:'휴무'}];
  if(query.has('longTitle'))title.screenSettings.title='긴 주문하기 제목 '.repeat(5);
  const interval=window.setInterval.bind(window);window.setInterval=(fn,ms,...args)=>{if(ms===30000)window.changeBusinessTime=value=>{const original=Date.now;Date.now=()=>Date.parse(value);try{fn(...args)}finally{Date.now=original}};return interval(fn,ms,...args)};
}
const noticeLocales={ko:['영업 안내','안내문 본문','주문 안내','주문 안내 본문','매장 웹툰'],en:['Business notice','Notice body','Order notice','Order notice body','Store comic'],ja:['営業案内','案内本文','注文案内','注文本文','店舗漫画'],'zh-CN':['营业通知','通知正文','订单说明','订单正文','店铺漫画'],'zh-TW':['營業通知','通知正文','訂單說明','訂單正文','店家漫畫']};
const noticeItems=(locale)=>{const [title,body,secondTitle,secondBody,comic]=noticeLocales[locale]??noticeLocales.ko;return [{id:'notice-1',type:'notice',title,blocks:[{id:'text-1',type:'text',text:body,fontSize:'large',bold:true,align:'center'},{id:'image-1',type:'image',imageUrl:'/fixture.svg'}]},{id:'notice-2',type:'notice',title:secondTitle,blocks:[{id:'text-2',type:'text',text:secondBody}]},{id:'notice-3',type:'notice',title:window.longNoticeTitle?'LongNoticeTitle'.repeat(12):'Image notice',blocks:[{id:'image-2',type:'image',imageUrl:'/fixture.svg'}]},{id:'legacy-1',type:'text',text:'Legacy title\\nLegacy body'},{id:'comic-1',type:'webtoon',title:comic,webtoonId:'1'}];};
if(noticeTest){localStorage.setItem('tdkon:qr-locale:v1','ko');window.noticePolls=0;window.orderPolls=0;window.comicFetches=0;const interval=window.setInterval.bind(window);window.setInterval=(fn,ms,...args)=>interval(fn,ms===45000?650:ms,...args);}
const names={en:'Buy 2, Get 1 Free',ja:'2個購入で1個無料','zh-CN':'买二送一','zh-TW':'買二送一'};
const discount={promotionId:11,menuId:1,name:'2+1 행사',nameTranslations:names,unitPrice:1000,amount:1000};
const fallback={promotionId:12,menuId:999,name:'한국어 전용 행사',unitPrice:1000,amount:100};
const time='2026-12-19T10:00:00+09:00';
const historyPayload={success:true,tableNo:'1',canViewOrders:false,canViewCurrentVisitOrders:true,orders:[],items:[],
ownRequests:[{qrOrderId:1,status:'PENDING',totalAmount:'3000',orderedAt:time,acceptedOrderId:null,acceptedAt:null,note:null,visitorAdultCount:null,visitorChildCount:null}],
ownRequestItems:[{qrOrderId:1,qrOrderItemId:1,menuId:1,itemName:'Menu 0',qty:3,unitPrice:'1000',totalAmount:'3000',options:[]}],pendingPromotions:{1:[discount,fallback]},
posOrders:[{orderId:1,acceptedQrOrderId:null,status:'ACCEPTED',totalAmount:'3000',effectiveTotalAmount:'3000',orderedAt:time}],
posItems:[{orderId:1,orderItemId:1,parentOrderItemId:null,menuId:1,itemType:'NORMAL',status:'NORMAL',itemName:'Menu 0',qty:3,originalQty:3,effectiveQty:3,cancelledQty:0,unitPrice:'1000',totalAmount:'3000',effectiveTotalAmount:'3000',kdsKind:'NONE',stage:null,postCookTimerEligible:false,postCookTimerMinutes:null,postCookTimerStartedAtMs:null,showCookingProgress:false,options:[]}],
confirmedPromotions:[{...discount,revision:1,orderId:1,orderItemIds:[1]},{...fallback,revision:1,orderId:1,orderItemIds:[]}],
confirmedSummary:{items:[{menuId:'1',itemName:'Menu 0',qty:3,totalAmount:3000,optionLabel:'',itemType:'NORMAL',orderItemIds:[1],components:[]}],grossAmount:3000,discountAmount:1100,prepaidAmount:0,totalAmount:1900,receivableAmount:1900}};
if(nameTest){localStorage.setItem('tdkon:qr-locale:v1','ko');localStorage.setItem('tdkon:qr-cart:v1',JSON.stringify([{menuId:1,qty:3,options:[]}]));}
function LanguageFixture(){const {openLanguageSettings}=useQrCustomerLanguage();return <button aria-label="fixture language" style={{position:'fixed',top:0,right:0,zIndex:99}} onClick={openLanguageSettings}>language</button>}
window.fetch=async input=>{const p=String(input);let data={success:true};if(p.includes('/menu-catalog')) data={success:true,categories:[{categoryId:1,name:'One',tabColor:null},{categoryId:2,name:'Two',tabColor:null}],menus,modifierGroups:[]};
else if(p.includes('/order-auth')) data={success:true,availability,authEnabled:false,authUnavailable:false,representativeState:'NONE',tableId:1,qrSessionId:1};
else if(nameTest&&p.includes('/promotion-preview')) data={success:true,subtotal:3000,discount:1100,expectedTotal:1900,discounts:[discount,fallback]};
else if((nameTest||noticeTest)&&p.includes('/table-orders')) {window.orderPolls=(window.orderPolls??0)+1;data=historyPayload;}
else if(noticeTest&&p.includes('/content')) {const u=new URL(p,location.origin);const items=noticeItems(u.searchParams.get('locale'));window.noticePolls++;data={success:true,items:u.searchParams.get('position')==='bottom'?[{id:'bottom-1',type:'notice',title:'Bottom',blocks:[{id:'bottom-text',type:'text',text:'Bottom notice body'},{id:'bottom-image',type:'image',imageUrl:'/fixture.svg'},{id:'bottom-image-2',type:'image',imageUrl:'/fixture.svg'}]}]:items.filter(item=>item.id!==window.noticeOff)};}
else if(noticeTest&&p.includes('/webtoons?id=')) {window.comicFetches++;const locale=new URL(p,location.origin).searchParams.get('locale');data={webtoon:{id:'1',slug:'comic',title:noticeItems(locale)[4].title,thumbnailUrl:'/fixture.svg',sceneGapPx:12,panels:[{id:'panel-1',imageUrl:'/fixture.svg',overlays:[{id:'overlay-1',kind:'TEXT',text:'Comic scene',x:10,y:10,width:80,fontSize:12,align:'center',color:'#fff',bubbleEnabled:false,bubbleColor:'#fff'}]}]}};}
else if(businessTest&&p.includes('/table-orders')) data={success:true,tableNo:'7'};
else if(businessTest&&p.includes('/content')) data={success:true,items:query.get('notice')==='off'?[]:[{id:'fixture-notice',type:'notice',title:'영업 안내',blocks:[{id:'body',type:'text',text:query.get('notice')==='long'?'긴 안내문 본문 '.repeat(150):'짧은 안내문 본문' },...(query.get('notice')==='image'?[{id:'image',type:'image',imageUrl:'/fixture.svg'}]:[])]}]};
else if(p.includes('/content')) data={success:true,items:[{id:'1',type:'webtoon',webtoonId:'1',title:'TEST webtoon'}]};return Response.json(data)};
createRoot(document.getElementById('root')).render(<Provider>{(nameTest||noticeTest||businessTest)&&<LanguageFixture/>}{query.has('history') ? <History titleData={{...title,screenSettings:defaultQrTitleScreenSettings('order_history')}} showAiAssistant={shouldShowQrHomeAiAssistant(!query.has('off'),query.has('available'),query.has('available'))}/> : <Menu tableOrderMode={!nameTest} showMenuOrderAiAssistant={!query.has('back')&&!query.has('off')} cartTableId={1} initialTitleData={title} initialOrderingStatus={{availability,authEnabled:false,authUnavailable:false}} />}</Provider>);`;
const bundle = await build({stdin:{contents:entry,loader:"tsx",resolveDir:process.cwd()},bundle:true,write:false,platform:"browser",format:"iife",jsx:"automatic",tsconfig:resolve("tsconfig.json"),define:{"process.env.NODE_ENV":'"production"'},plugins:[{name:"next-stubs",setup(b){
  b.onResolve({filter:/^next\/(image|navigation|link)$/},args=>({path:args.path,namespace:"fixture"}));
  b.onLoad({filter:/.*/,namespace:"fixture"},args=>({loader:"tsx",resolveDir:process.cwd(),contents:args.path==='next/navigation'?"export const useRouter=()=>({push(){},replace(){},refresh(){},back(){}}); export const usePathname=()=>location.search.includes('history')?'/qrorder':'/qrorder/order'; export const useSearchParams=()=>new URLSearchParams();":args.path==='next/link'?"import React from 'react'; export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}":"import React from 'react'; export default function Image({unoptimized,fill,priority,...props}){return <img {...props} style={{...props.style,...(fill?{position:'absolute',width:'100%',height:'100%',inset:0}:{})}}/>}"}));
}}]});
const cssFiles=(await readdir('.next/static/chunks')).filter(name=>name.endsWith('.css'));
const css=(await Promise.all(cssFiles.map(name=>readFile(resolve('.next/static/chunks',name),'utf8')))).join('\n');
const server=createServer((req,res)=>{if(req.url==='/fixture.js'){res.setHeader('content-type','text/javascript');res.end(bundle.outputFiles[0].text)}else if(req.url==='/fixture.css'){res.setHeader('content-type','text/css');res.end(css)}else if(req.url==='/fixture.svg'){res.setHeader('content-type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a64"/></svg>')}else{res.setHeader('content-type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><body class="min-h-full flex flex-col"><div id="root"></div><script src="/fixture.js"></script>')}});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const base=new URL(`http://127.0.0.1:${server.address().port}`);
try { await withPromotionChrome({base,cookie:'fixture=1',viewport:{width:390,height:844,deviceScaleFactor:1,mobile:true}},async({navigate,wait,evaluate,send,setViewport,screenshot})=>{
  if(process.argv.includes('--business-states')) {
    const card=`document.querySelector('[data-qr-menu-background-anchor="title"]')`, hero=`document.querySelector('[data-qr-fixed-hero]')`, backdrop=`document.querySelector('[data-qr-menu-backdrop]')`;
    const geometry=`(()=>{const h=${hero}.getBoundingClientRect(),t=${card}.getBoundingClientRect(),b=${backdrop}.getBoundingClientRect();return {hero:h.top+h.height/2,title:t.top+t.height/2,background:b.top,height:t.height,y:scrollY}})()`;
    const centered=`(()=>{const r=${geometry};return Math.max(Math.abs(r.hero-r.title),Math.abs(r.title-r.background))<=1})()`;
    const states=[['open','영업 중','short'],['before','영업 시작','off'],['break','브레이크타임','long'],['closed','영업 종료','image'],['holiday','오늘 휴무','short']];
    for(const width of [360,390,430]) {
      await setViewport({width,height:844,deviceScaleFactor:1,mobile:true});
      for(const [state,status,variant] of states) {
        const ai=state==='open'||state==='break';
        await navigate('/?business='+state+'&notice='+variant+(ai?'':'&off'));
        await wait(`!!${card} && ${card}.innerText.includes(${JSON.stringify(status)}) && !!document.querySelector('[data-qr-menu-page]')`,`${state} status ${width}`);
        await wait(centered,`${state} center ${width}`);
        if(variant==='off')assert.ok(await evaluate(`!document.body.innerText.includes('영업 안내')`));
        else await wait(`document.body.innerText.includes(${JSON.stringify(variant==='long'?'긴 안내문 본문':'짧은 안내문 본문')})`,"existing order notice body expanded");
        if(variant==='image')await wait(`[...document.querySelectorAll('img')].filter(img=>img.getAttribute('src')==='/fixture.svg'&&img.naturalWidth>0).length>1`,"notice image loaded");
        assert.equal(await evaluate(`!!document.querySelector('section[aria-label="AI 도우미"]')`),ai);
        console.log('BUSINESS FIXTURE',width,state,JSON.stringify(await evaluate(geometry)));
      }
    }
    await setViewport({width:360,height:844,deviceScaleFactor:1,mobile:true});
    await navigate('/?business=break&notice=long&longTitle');await wait(`!!${card}&&!!document.querySelector('[data-qr-menu-page]')`,"long title fixture");await wait(centered,"long title initial");
    const before=await evaluate(geometry);
    await evaluate(`${card}.style.width='190px'`);await wait(`(${geometry}).height>${before.height}+1&&${centered}`,"title resize updates centered position");
    const bigger=await evaluate(geometry);
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:110,y:400,deltaX:0,deltaY:500});
    await wait(`scrollY>${bigger.y}+100`,"user scroll fixture");await sleep(300);
    const userY=await evaluate('scrollY');await evaluate(`${card}.style.width='240px';window.changeBusinessTime('2026-12-20T18:00:00+09:00')`);
    await wait(`${card}.innerText.includes('영업 중')`,"business status refreshed");await sleep(250);
    assert.ok(Math.abs((await evaluate('scrollY'))-userY)<=1,"title and business refresh preserves user scroll");
    console.log('PASS five business statuses, notice off/short/long/image, AI on/off, dynamic title and user scroll');
    return;
  }
  if(process.argv.includes('--notice-before')) {
    await navigate('/?history&notices');
    await wait("document.body.innerText.includes('안내문 본문') && [...document.querySelectorAll('section[aria-label=\"매장 안내\"] img')].some(img=>img.naturalWidth>0)",'original expanded notice');
    await sleep(300);
    await screenshot('.codex-backups/qr-history-notice-before.png');
    console.log('PASS baseline screenshot: body visible immediately');
    return;
  }
  if(process.argv.includes('--notice-accordion')) {
    const heading=id=>`document.querySelector('[data-qr-top-notice="${id}"] > button')`;
    const body=id=>`document.querySelector('[data-qr-top-notice="${id}"] [data-qr-notice-body]')`;
    const expanded=id=>`${heading(id)}?.getAttribute('aria-expanded')==='true'`;
    const collapsed=`document.querySelectorAll('[data-qr-top-notice]').length===5 && [...document.querySelectorAll('[data-qr-top-notice] > button')].every(b=>b.getAttribute('aria-expanded')==='false')`;
    const initialGeometry=`(()=>{const h=document.querySelector('[data-qr-fixed-hero]')?.getBoundingClientRect(),t=document.querySelector('[data-qr-menu-background-anchor="title"]')?.getBoundingClientRect(),b=document.querySelector('[data-qr-history-backdrop]')?.getBoundingClientRect();return h&&t&&b&&Math.abs((h.top+h.bottom-t.top-t.bottom)/2)<=1&&Math.abs((t.top+t.bottom)/2-b.top)<=1})()`;
    const noOverflow=`document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('[data-qr-top-notice]')].every(e=>e.getBoundingClientRect().right<=innerWidth+1 && e.getBoundingClientRect().left>=-1)`;
    for(const width of [360,390,430]) {
      await setViewport({width,height:844,deviceScaleFactor:1,mobile:true}); await navigate('/?history&notices');
      await wait(collapsed,`all collapsed ${width}`); await wait(initialGeometry,`history title alignment ${width}`);
      assert.ok(await evaluate(noOverflow));
      assert.ok(await evaluate(`[...document.querySelectorAll('[data-qr-notice-body]')].every(e=>e.hidden && !e.hasChildNodes() && e.getBoundingClientRect().height===0)`));
      assert.equal(await evaluate('window.comicFetches'),0);
      assert.ok(await evaluate(`${heading('notice-1')}.getBoundingClientRect().height>=44`));
      assert.equal(await evaluate(`${heading('notice-1')}.lastElementChild.querySelector('path').getAttribute('d')`),'m6 9 6 6 6-6');
      await wait("document.body.innerText.includes('Bottom notice body') && document.body.innerText.includes('Menu 0')",'bottom and history order remain');
      await wait("[...document.querySelectorAll('[data-qr-history-bottom-content] img')].every(e=>e.naturalWidth>0) && document.querySelectorAll('[data-qr-history-bottom-content] img').length===2",'bottom images load');
      await evaluate("document.querySelector('[data-qr-history-bottom-content] img').scrollIntoView({block:'center',behavior:'instant'})");
      assert.ok(await evaluate(`Math.abs(document.querySelector('[data-qr-menu-background-anchor="title"]').getBoundingClientRect().top)<=1`),'history title remains sticky through bottom notices');
      await evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))");
      await wait(initialGeometry,`history center restored ${width}`);
      if(width===390) await screenshot('.codex-backups/qr-history-notice-collapsed.png');
      const before=await evaluate('scrollY');
      const point=await evaluate(`(()=>{const r=${heading('notice-1')}.getBoundingClientRect();return {x:r.x+12,y:r.y+r.height/2}})()`);
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await wait(`${expanded('notice-1')} && ${body('notice-1')}.querySelector('img')?.naturalWidth>0`,'mixed notice expanded');
      assert.equal(await evaluate(`${heading('notice-1')}.lastElementChild.querySelector('path').getAttribute('d')`),'m6 15 6-6 6 6');
      assert.ok(await evaluate(`Math.abs(scrollY-${before})<=1`),'expansion should not reset scroll');
      assert.ok(await evaluate(noOverflow));
      const style=await evaluate(`(()=>{const s=getComputedStyle(${body('notice-1')}.querySelector('p'));return {size:s.fontSize,weight:s.fontWeight,align:s.textAlign}})()`);
      assert.deepEqual(style,{size:'18px',weight:'700',align:'center'});
      if(width===390) await screenshot('.codex-backups/qr-history-notice-expanded.png');
      await evaluate(`${heading('notice-2')}.click();${heading('notice-3')}.click();${heading('legacy-1')}.click()`);
      await wait(`${expanded('notice-2')} && ${expanded('notice-3')} && ${expanded('legacy-1')}`,'independent expansion');
      assert.ok(await evaluate(expanded('notice-1')));
      await wait(`${body('notice-3')}.querySelector('img')?.naturalWidth>0 && ${body('legacy-1')}.innerText.includes('Legacy body')`,'image-only and legacy');
      await evaluate(`${heading('notice-1')}.click()`);
      await wait(`${body('notice-1')}.hidden && !${body('notice-1')}.hasChildNodes()`,'collapse and remove content');
      assert.ok(await evaluate(expanded('notice-2')));
      assert.ok(await evaluate(noOverflow));
      await evaluate("window.longNoticeTitle=true;window.dispatchEvent(new Event('focus'))");
      await wait(`${heading('notice-3')}.innerText.startsWith('LongNoticeTitle') && ${heading('notice-3')}.getBoundingClientRect().height>44`,'long title wraps');
      assert.ok(await evaluate(noOverflow));
    }
    console.log('PASS collapsed, independent toggle, mixed/text/image/legacy, touch size, title geometry, no overflow at 360/390/430');
    await evaluate(`${heading('comic-1')}.click()`);
    await wait(`${body('comic-1')}.querySelectorAll('img').length===2 && ${body('comic-1')}.textContent.includes('Comic scene')`,'inline comic scenes');
    assert.ok(await evaluate(noOverflow));
    const counts=await evaluate('({orders:window.orderPolls,notices:window.noticePolls})');
    await evaluate('window.scrollTo(0,250);window.dispatchEvent(new Event("focus"))');
    await wait(`window.orderPolls>${counts.orders}&&window.noticePolls>${counts.notices}`,'normal poll and focus refresh');
    assert.ok(await evaluate(`${expanded('notice-2')} && ${expanded('comic-1')}`));
    const languages=[['en','English','Order notice','Order notice body'],['ja','日本語','注文案内','注文本文'],['zh-CN','简体中文','订单说明','订单正文'],['zh-TW','繁體中文','訂單說明','訂單正文'],['ko','한국어','주문 안내','주문 안내 본문']];
    for(const [locale,label,title,content] of languages) {
      await evaluate(`document.querySelector('[aria-label="fixture language"]').click()`);
      await wait(`!!document.querySelector('[aria-labelledby="qr-language-title"]')`,'language dialog');
      await evaluate(`([...document.querySelectorAll('[aria-labelledby="qr-language-title"] button')].find(b=>b.firstElementChild?.textContent===${JSON.stringify(label)})).click()`);
      await wait(`document.documentElement.lang===${JSON.stringify(locale)} && ${heading('notice-2')}?.innerText===${JSON.stringify(title)} && ${body('notice-2')}?.innerText===${JSON.stringify(content)}`,`localized title and body ${locale}`);
      assert.ok(await evaluate(expanded('notice-2')));
    }
    await wait(`${body('comic-1')}.querySelectorAll('img').length===2`,'comic after locale switch');
    await evaluate(`${body('comic-1')}.querySelector('button').click()`);
    await wait("[...document.querySelectorAll('main h1')].some(e=>e.textContent==='매장 웹툰')",'full comic reader');
    await evaluate(`document.querySelector('main button[aria-label="메뉴 펼치기"]').click()`);
    await wait(`!!document.querySelector('main nav button[aria-label="홈"]')`,'reader home available');
    await evaluate(`document.querySelector('main nav button[aria-label="홈"]').click()`);
    await wait(collapsed,'webtoon home reset');
    await evaluate(`${heading('notice-2')}.click();Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));`);
    assert.ok(await evaluate(expanded('notice-2')));
    await evaluate(`Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));`);
    await wait(collapsed,'tab or app return reset');
    await evaluate(`${heading('notice-2')}.click();window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'))`);
    await wait(collapsed,'app return while the document stays visible');
    await evaluate(`${heading('notice-2')}.click();window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))`);
    await wait(collapsed,'back-forward cache reset');
    await evaluate(`${heading('notice-2')}.click();window.noticeOff='notice-2';window.dispatchEvent(new Event('focus'))`);
    await wait(`!${heading('notice-2')}`,'OFF notice removed');
    await evaluate(`window.noticeOff=undefined;window.dispatchEvent(new Event('focus'))`);
    await wait(collapsed,'ON notice reappears collapsed');
    await evaluate(`${heading('notice-2')}.click()`);
    await send('Page.reload');await wait(collapsed,'reload reset');
    await navigate('/?notices');
    await wait("document.body.innerText.includes('안내문 본문') && document.body.innerText.includes('주문 안내 본문')",'order top expanded as before');
    assert.equal(await evaluate("document.querySelectorAll('[data-qr-top-notice]').length"),0);
    await navigate('/?history&notices'); await wait(collapsed,'return from order reset');
    console.log('PASS inline/full comic, polling, five locales, OFF/ON, visibility/BFCache/reload and order return');
    return;
  }
  const geometry=`(()=>{const h=document.querySelector('[data-qr-fixed-hero]').getBoundingClientRect(),t=document.querySelector('[data-qr-menu-background-anchor="title"]').getBoundingClientRect(),b=document.querySelector('[data-qr-menu-backdrop]').getBoundingClientRect();return {heroTop:h.top,heroBottom:h.bottom,heroCenter:(h.top+h.bottom)/2,titleTop:t.top,titleBottom:t.bottom,titleCenter:(t.top+t.bottom)/2,backgroundTop:b.top,scrollY:window.scrollY,opacity:getComputedStyle(document.querySelector('[data-qr-menu-backdrop]')).backgroundColor}})()`;
  for(const width of [360,390,430]) {
    await setViewport({width,height:844,deviceScaleFactor:1,mobile:true}); await navigate('/');
    await wait("!!document.querySelector('[data-qr-menu-page]') && !!document.querySelector('[data-qr-fixed-hero]')",`render ${width}`); await sleep(350);
    const initial=await evaluate(geometry); console.log('FIXTURE INITIAL',width,JSON.stringify(initial));
    assert.ok(Math.abs(initial.heroCenter-initial.titleCenter)<=1 && Math.abs(initial.titleCenter-initial.backgroundTop)<=1);
    assert.equal(initial.opacity,'rgb(255, 255, 255)');
    const clip = await evaluate(`(() => {const button=[...document.querySelectorAll('button')].find(el=>el.textContent==='TEST webtoon'); const r=button.getBoundingClientRect();return {x:r.x+window.scrollX,y:r.y+window.scrollY,width:r.width,height:r.height,scale:1}})()`);
    const screenshot = await send('Page.captureScreenshot',{format:'png',clip});
    const pixels = await sharp(Buffer.from(screenshot.data,'base64')).removeAlpha().raw().toBuffer();
    assert.ok(pixels.some(value=>value<140),'webtoon title ink must be visible above the white backdrop');
    assert.ok(await evaluate(`!!document.querySelector('section[aria-label="AI 도우미"]')`));
    await evaluate(`window.scrollTo(0,${initial.scrollY+35})`); await sleep(100);
    const middle=await evaluate(geometry);
    assert.ok(Math.abs(middle.titleCenter-middle.backgroundTop)<=1);
    assert.ok(Math.abs((initial.titleTop-middle.titleTop)-35)<=1 && Math.abs((initial.backgroundTop-middle.backgroundTop)-35)<=1);
    await evaluate('window.scrollTo(0,0)'); await sleep(150);
    const lower=await evaluate(geometry); console.log('FIXTURE MAX DOWN',width,JSON.stringify(lower)); assert.ok(Math.abs(lower.heroBottom-lower.titleTop)<=1); assert.ok(Math.abs(lower.titleCenter-lower.backgroundTop)<=1);
    const x=5,y=lower.titleBottom+20;
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]}); await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+80,id:1}]}); await sleep(100);
    const pulled=await evaluate(geometry); assert.ok(pulled.titleTop<=pulled.heroBottom+1); await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await evaluate('window.scrollTo(0,1000)');await sleep(150);
    const sticky=await evaluate(`(()=>({header:document.querySelector('[data-qr-header]').getBoundingClientRect().top,title:document.querySelector('[data-qr-menu-background-anchor="title"]').getBoundingClientRect().bottom,scroll:window.scrollY}))()`);
    assert.ok(Math.abs(sticky.header)<=1 && sticky.title<=0 && sticky.scroll>0);
  }
  const before=await evaluate('window.scrollY');
  await setViewport({width:430,height:700,deviceScaleFactor:1,mobile:true}); await evaluate("window.dispatchEvent(new Event('focus'))"); await sleep(200);
  assert.ok(Math.abs(await evaluate('window.scrollY')-before)<=1,'viewport height and focus must preserve scroll');
  await setViewport({width:844,height:390,deviceScaleFactor:1,mobile:true}); await navigate('/');
  await wait("!!document.querySelector('[data-qr-menu-page]') && !!document.querySelector('[data-qr-fixed-hero]')",'landscape render'); await sleep(350);
  const landscape=await evaluate(geometry); console.log('FIXTURE LANDSCAPE',JSON.stringify(landscape));
  assert.ok(Math.abs(landscape.heroCenter-landscape.titleCenter)<=1 && Math.abs(landscape.titleCenter-landscape.backgroundTop)<=1);
  await navigate('/?back=1'); await wait("!!document.querySelector('[data-qr-menu-page]')",'back-forward entry'); await sleep(250);
  const restored=await evaluate(geometry); assert.ok(Math.abs(restored.heroCenter-restored.titleCenter)<=1,'history navigation must center order screen');
  assert.equal(await evaluate(`!!document.querySelector('section[aria-label="AI 도우미"]')`),false);
  await evaluate("window.scrollTo(0,700); window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))"); await sleep(100);
  const pageShow=await evaluate(geometry); assert.ok(Math.abs(pageShow.heroCenter-pageShow.titleCenter)<=1,'BFCache activation must center order screen');
  console.log('PASS synthetic API real components: center, max lower, touch and sticky at 360/390/430');
  await setViewport({width:390,height:844,deviceScaleFactor:1,mobile:true});
  for (const [query, expected] of [['history&available',true],['history',false],['history&available&off',false]]) {
    await navigate('/?'+query);
    await wait(`!!document.querySelector('[data-qr-history-backdrop]') && [...document.querySelectorAll('button')].some(b=>b.textContent==='TEST webtoon')`, `history content ${query}`);
    const clip = await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.textContent==='TEST webtoon');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()`);
    const screenshot = await send('Page.captureScreenshot',{format:'png',clip});
    const pixels = await sharp(Buffer.from(screenshot.data,'base64')).removeAlpha().raw().toBuffer();
    assert.ok(pixels.some(value=>value<140),'history webtoon title ink must be visible');
    assert.equal(await evaluate(`!!document.querySelector('section[aria-label="AI 도우미"]')`),expected);
  }
  console.log('PASS synthetic history notice painting, AI available, unavailable and display OFF');
  const languages=[['ko','한국어','2+1 행사'],['en','English','Buy 2, Get 1 Free'],['ja','日本語','2個購入で1個無料'],['zh-CN','简体中文','买二送一'],['zh-TW','繁體中文','買二送一']];
  for (const mode of ['cart','history']) {
    await navigate(mode==='cart'?'/?promotionNames=cart':'/?history&promotionNames=history');
    if(mode==='cart') {
      await wait(`!!document.querySelector('[data-qr-menu-page]') && !!document.querySelector('[data-qr-cart-sheet] button[aria-expanded]') && document.querySelector('[data-qr-cart-sheet]').textContent.includes('Menu 0')`, 'fixture cart loaded');
      await evaluate(`document.querySelector('[data-qr-cart-sheet] button[aria-expanded]').click()`);
    } else {
      await wait(`!!document.querySelector('button[aria-controls="qr-order-summary-body"]')`, 'history summary loaded');
      await evaluate(`document.querySelector('button[aria-controls="qr-order-summary-body"]').click()`);
    }
    const scope=mode==='cart'?`document.querySelector('[data-qr-cart-sheet]')`:'document.body';
    await wait(`(${scope}).textContent.includes('2+1 행사') && (${scope}).textContent.includes('한국어 전용 행사')`, `Korean promotion ${mode}`);
    for (const [locale,label,name] of languages) {
      await evaluate(`document.querySelector('button[aria-label="fixture language"]').click()`);
      await wait(`!!document.querySelector('[role="dialog"][aria-labelledby="qr-language-title"]')`, 'language dialog');
      await evaluate(`([...document.querySelectorAll('[aria-labelledby="qr-language-title"] button')].find(b=>b.firstElementChild?.textContent===${JSON.stringify(label)})).click()`);
      const matches = `([...(${scope}).querySelectorAll('span,small')].filter(e=>e.textContent===${JSON.stringify(name)}).length)`;
      await wait(`document.documentElement.lang===${JSON.stringify(locale)} && ${matches}>=${mode==='cart'?1:3}`, `${mode} ${locale} name`);
      assert.ok(await evaluate(`(${scope}).textContent.includes('한국어 전용 행사')`));
      for(const [, , other] of languages.filter(entry=>entry[2]!==name)) assert.equal(await evaluate(`([...(${scope}).querySelectorAll('span,small')].some(e=>e.textContent===${JSON.stringify(other)}))`),false);
    }
    console.log(`PASS real ${mode} component five-language live promotion names and Korean fallback`);
  }
});} finally {await new Promise(done=>server.close(done))}
