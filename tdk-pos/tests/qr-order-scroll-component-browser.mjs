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
const aiTest=query.has('assistant');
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
if(aiTest){localStorage.setItem('tdkon:qr-locale:v1',query.get('locale')??'ko');localStorage.setItem('tdkon:qr-cart:v1:table:1',JSON.stringify([{menuId:1,qty:3,options:[]}]));window.aiRequests=[];}
function LanguageFixture(){const {openLanguageSettings}=useQrCustomerLanguage();return <button aria-label="fixture language" style={{position:'fixed',top:0,right:0,zIndex:99}} onClick={openLanguageSettings}>language</button>}
window.fetch=async (input,options)=>{const p=String(input);let data={success:true};if(p==='/api/qr/ai-assistant'){
  if(!aiTest)throw new Error('AI outside its fixture');
  const request=JSON.parse(options.body);window.aiRequests.push(request);
  await new Promise(resolve=>setTimeout(resolve,request.question==='slow'?900:250));
  if(request.question==='limit')return Response.json({success:false,code:'ACCESS_QUESTION_LIMIT'},{status:429});
  if(request.question==='error')throw new TypeError('synthetic network failure');
  return Response.json({success:true,answer:request.question==='long'?'Long fixture answer '.repeat(120):'Fixture reply '+request.language+': '+request.question});
}
if(p.includes('/menu-catalog')) data={success:true,categories:[{categoryId:1,name:'One',tabColor:null},{categoryId:2,name:'Two',tabColor:null}],menus,modifierGroups:[]};
else if(p.includes('/order-auth')) data={success:true,availability,authEnabled:false,authUnavailable:false,representativeState:'NONE',tableId:1,qrSessionId:1};
else if(nameTest&&p.includes('/promotion-preview')) data={success:true,subtotal:3000,discount:1100,expectedTotal:1900,discounts:[discount,fallback]};
else if((nameTest||noticeTest||aiTest)&&p.includes('/table-orders')) {window.orderPolls=(window.orderPolls??0)+1;data=historyPayload;}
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
const cssDir=process.argv.includes('--assistant') ? '.next/dev/static/chunks' : '.next/static/chunks';
const cssFiles=(await readdir(cssDir)).filter(name=>name.endsWith('.css'));
const css=(await Promise.all(cssFiles.map(name=>readFile(resolve(cssDir,name),'utf8')))).join('\n');
const server=createServer((req,res)=>{if(req.url==='/fixture.js'){res.setHeader('content-type','text/javascript');res.end(bundle.outputFiles[0].text)}else if(req.url==='/fixture.css'){res.setHeader('content-type','text/css');res.end(css)}else if(req.url==='/fixture.svg'){res.setHeader('content-type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a64"/></svg>')}else{res.setHeader('content-type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><body class="min-h-full flex flex-col"><div id="root"></div><script src="/fixture.js"></script>')}});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const base=new URL(`http://127.0.0.1:${server.address().port}`);
try { await withPromotionChrome({base,cookie:'fixture=1',viewport:{width:390,height:844,deviceScaleFactor:1,mobile:true}},async({navigate,wait,evaluate,send,setViewport,screenshot})=>{
  if (process.argv.includes("--assistant")) {
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    const trigger = 'document.querySelector(\'section:has(>button[aria-haspopup="dialog"]) + dialog:has([role="log"])\')?.previousElementSibling.querySelector("button")';
    const modal = 'document.querySelector(\'dialog[open]:has([role="log"])\')';
    const editor = `${modal}?.querySelector("textarea")`;
    const submit = `${modal}?.querySelector("form")`;
    const label = (text, target) => `${target}?.textContent.trim()===${JSON.stringify(text)}`;
    const enter = text => evaluate(`(() => {
      const input=${editor};
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(input,${JSON.stringify(text)});
      input.dispatchEvent(new Event("input",{bubbles:true}));
    })()`);
    const locales = [
      ["ko", "AI 도우미", "닫기", "전송"],
      ["en", "AI Assistant", "Close", "Send"],
      ["ja", "AIアシスタント", "閉じる", "送信"],
      ["zh-CN", "AI助手", "关闭", "发送"],
      ["zh-TW", "AI 助理", "關閉", "傳送"],
    ];
    for (const width of [360,390,430]) {
      await setViewport({width,height:844,deviceScaleFactor:1,mobile:true});
      for (const [locale,title,close,sendLabel] of locales) {
        await navigate(`/?assistant&locale=${locale}`);
        await wait(`${label(title, trigger)} && !!document.querySelector('[data-qr-category-tab="2"]')`, `AI trigger ${locale} ${width}`);
        await evaluate('document.querySelector(\'[data-qr-category-tab="2"]\').click()');
        await wait(`document.querySelector('[data-qr-category-tab="2"]').getAttribute('aria-pressed')==='true'`, "category selected");
        await sleep(400);
        const initial = await evaluate(`({scroll:scrollY,cart:localStorage.getItem('tdkon:qr-cart:v1:table:1'),lang:document.documentElement.lang})`);
        assert.ok(initial.scroll > 0 && JSON.parse(initial.cart)[0].qty === 3);
        await evaluate(`${trigger}.click()`);
        await wait(`!!${modal}`, "opened assistant");
        assert.equal(await evaluate(`${modal}.querySelector('header button').ariaLabel`), close);
        assert.ok(await evaluate(label(sendLabel, `${submit}.querySelector("button")`)));
        assert.ok(await evaluate(`(() => {const r=${modal}.getBoundingClientRect();return getComputedStyle(${modal}).position==='fixed'&&r.left===0&&r.right===innerWidth&&r.top===0&&r.bottom===innerHeight&&r.height===innerHeight&&innerWidth===${width}})()`), "assistant must cover the full visible QR viewport");
        assert.equal(await evaluate(`${modal}.querySelector('textarea')===document.activeElement`), false, "opening the assistant must not focus the question input");
        await enter("first");
        await evaluate(`${submit}.requestSubmit();${submit}.requestSubmit();`);
        await wait(`window.aiRequests.length===1 && ${submit}.querySelector("button").disabled && !${modal}.innerText.includes('Fixture reply')`, "one request while waiting");
        await wait(`${modal}.innerText.includes(${JSON.stringify(`Fixture reply ${locale}: first`)})`, "localized response");
        if (width === 390 && locale === "ko") {
          await evaluate(`${modal}.querySelector('textarea').focus()`);
          await setViewport({width,height:470,deviceScaleFactor:1,mobile:true});
          await wait(`Math.abs(${modal}.getBoundingClientRect().height-innerHeight)<2 && ${submit}.getBoundingClientRect().bottom<=innerHeight+1`, "keyboard viewport keeps input and send visible");
          assert.ok(await evaluate(`(() => {const h=${modal}.querySelector('header').getBoundingClientRect(),f=${submit}.getBoundingClientRect(),p=${modal}.getBoundingClientRect();return h.top>=0&&h.bottom<p.height&&f.top>h.bottom&&f.bottom<=innerHeight+1})()`));
          await setViewport({width,height:844,deviceScaleFactor:1,mobile:true});
          await wait(`Math.abs(${modal}.getBoundingClientRect().height-innerHeight)<2 && ${submit}.getBoundingClientRect().bottom<=innerHeight+1`, "closing keyboard restores full viewport");
        }
        await evaluate(`${modal}.querySelector('header button').click()`);
        await wait(`!${modal}`, "closed assistant");
        assert.deepEqual(await evaluate(`({scroll:scrollY,cart:localStorage.getItem('tdkon:qr-cart:v1:table:1'),lang:document.documentElement.lang})`), initial);
        assert.ok(await evaluate(`document.querySelector('[data-qr-category-tab="2"]').ariaPressed==='true'`));
        if (width !== 390 || locale !== "ko") continue;
        await evaluate(`${trigger}.click()`);
        assert.ok(await evaluate(`${modal}.innerText.includes("Fixture reply ko: first")`));
        await enter("second");
        await evaluate(`${submit}.requestSubmit()`);
        await wait(`${modal}.innerText.includes("Fixture reply ko: second")`, "follow-up response");
        const requests = await evaluate("window.aiRequests");
        assert.deepEqual(requests.map(request => request.language), ["ko", "ko"]);
        assert.equal(requests[0].conversationId, requests[1].conversationId);
        assert.notEqual(requests[0].idempotencyKey, requests[1].idempotencyKey);
        await enter("long");
        await evaluate(`${submit}.requestSubmit()`);
        await wait(`${modal}.innerText.includes("Long fixture answer")`, "long answer for scroll behavior");
        await evaluate(`${modal}.querySelector('[role="log"]').scrollTop=0`);
        await wait(`${modal}.querySelector('[role="log"]').scrollTop===0`, "reader can scroll to previous conversation");
        await enter("slow");
        await evaluate(`${submit}.requestSubmit()`);
        await wait(`window.aiRequests.length===4 && ${modal}.innerText.includes("slow") && !${modal}.innerText.includes("Fixture reply ko: slow")`, "slow answer is pending");
        await evaluate(`${modal}.querySelector('[role="log"]').scrollTop=0`);
        await wait(`${modal}.innerText.includes("Fixture reply ko: slow")`, "slow answer arrives while reading history");
        assert.ok(await evaluate(`${modal}.querySelector('[role="log"]').scrollTop<56`), "new answer must not move a reader away from older messages");
        await enter("limit");
        await evaluate(`${submit}.requestSubmit()`);
        await wait(`${modal}.innerText.includes("질문 횟수를 모두 사용했습니다.")`, "limit message");
        await enter("error");
        await evaluate(`${submit}.requestSubmit()`);
        await wait(`${modal}.innerText.includes("답변이 도착했는지 확인할 수 없습니다.")`, "network error message");
        assert.equal(await evaluate("window.aiRequests.length"), 6);
      }
    }
    for (const path of ["/?assistant&off", "/?assistant&history", "/?assistant&history&available&off"]) {
      await navigate(path);
      await wait('!!document.querySelector("[data-qr-title-stack]")', "QR view loaded");
      assert.equal(await evaluate(`!!${trigger}`), false);
      assert.equal(await evaluate("window.aiRequests.length"), 0);
    }
    await navigate("/?assistant&history&available");
    await wait(label("AI 도우미", trigger), "order history assistant");
    await evaluate(`${trigger}.click()`);
    await wait(`!!${modal}`, "order history dialog");
    await evaluate(`${modal}.querySelector('header button').click()`);
    await wait(`!${modal}`, "order history dialog closed");
    assert.equal(await evaluate("window.aiRequests.length"), 0);
    console.log("PASS QR assistant mobile 360/390/430, 5 languages, fullscreen, simulated keyboard resize, scroll following, gating, transcript, deduplication, limits/errors, menu and cart state");
    return;
  }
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
  if(process.argv.includes('--notice-fullscreen')) {
    const heading=id=>`document.querySelector('[data-qr-top-notice="${id}"] > button')`;
    const dialog=`document.querySelector('[data-qr-fullscreen-notice]')`;
    for(const width of [360,390,430]) for(const route of ['/?history&notices','/?notices']) {
      await setViewport({width,height:844,deviceScaleFactor:1,mobile:true}); await navigate(route);
      await wait(`document.querySelectorAll('[data-qr-top-notice] > button').length===5`,`title-only ${route} ${width}`);
      assert.equal(await evaluate("document.querySelectorAll('[data-qr-notice-body]').length"),0);
      assert.equal(await evaluate('window.comicFetches'),0);
      await evaluate('window.scrollTo(0,120)');
      const before=await evaluate('scrollY');
      await evaluate(`${heading('notice-1')}.click()`);
      await wait(`${dialog}?.innerText.includes('안내문 본문') && ${dialog}.querySelector('img')?.naturalWidth>0`,`full-screen mixed content ${route} ${width}`);
      assert.ok(await evaluate(`${dialog}.getBoundingClientRect().width>=innerWidth-1 && ${dialog}.getBoundingClientRect().height>=innerHeight-1 && document.querySelector('#root').inert`));
      assert.ok(await evaluate(`Math.abs(document.body.getBoundingClientRect().top+${before})<=1`));
      if(route.includes('history')) { await evaluate('window.history.back()'); await wait(`!${dialog}`,'back closes only notice'); }
      else { await evaluate(`${dialog}.querySelector('button:last-of-type').click()`); await wait(`!${dialog}`,'last close button'); }
      assert.ok(await evaluate(`Math.abs(scrollY-${before})<=1`));
      assert.equal(await evaluate("document.querySelector('#root').inert"),false);
      await evaluate(`${heading('notice-2')}.click()`); await wait(`${dialog}?.innerText.includes('주문 안내 본문')`,'text content in dialog');
      await evaluate(`${dialog}.querySelector('header button').click()`); await wait(`!${dialog}`,'X closes notice');
    }
    await navigate('/?history&notices');
    await wait(`!!${heading('comic-1')}`,'webtoon title'); await evaluate(`${heading('comic-1')}.click()`);
    await wait(`${dialog}?.querySelectorAll('img').length===2 && ${dialog}?.textContent.includes('Comic scene')`,'webtoon scenes in dialog');
    await evaluate(`${dialog}.querySelector('button:last-of-type').click()`); await wait(`!${dialog}`,'webtoon close');
    for(const [locale,label,title,body] of [['ko','한국어','영업 안내','안내문 본문'],['en','English','Business notice','Notice body'],['ja','日本語','営業案内','案内本文'],['zh-CN','简体中文','营业通知','通知正文'],['zh-TW','繁體中文','營業通知','通知正文']]) {
      await evaluate(`document.querySelector('[aria-label="fixture language"]').click()`);
      await wait(`!!document.querySelector('[aria-labelledby="qr-language-title"]')`,'language selector');
      await evaluate(`([...document.querySelectorAll('[aria-labelledby="qr-language-title"] button')].find(b=>b.firstElementChild?.textContent===${JSON.stringify(label)})).click()`);
      await wait(`document.documentElement.lang===${JSON.stringify(locale)} && ${heading('notice-1')}?.innerText.includes(${JSON.stringify(title)})`,`localized notice title ${locale}`);
      await evaluate(`${heading('notice-1')}.click()`);
      await wait(`${dialog}?.innerText.includes(${JSON.stringify(body)})`,`localized modal content ${locale}`);
      await evaluate(`${dialog}.querySelector('button:last-of-type').click()`); await wait(`!${dialog}`,'localized modal close');
    }
    console.log('PASS fullscreen top notices in order/history, 360/390/430, title-only, text/image/webtoon, back/X/footer close, background and scroll restoration');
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
