import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL(process.env.TDK_QR_TEST_BASE_URL ?? "http://127.0.0.1:3017");
assert.ok(base.protocol === "http:" && ["127.0.0.1", "localhost"].includes(base.hostname), "Use a local TEST service");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const tag = `QRC${randomBytes(6).toString("hex")}`;
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const identifier = Array.from(randomBytes(16), b => alphabet[b % alphabet.length]).join("");
let staffId, tableId, codeId, visitId;
let initialTvState;
const visitorHashes = new Set();
try {
  assert.equal((await db.query("SELECT DATABASE() name"))[0][0].name, "TDK_POS_TEST");
  assert.equal((await (await fetch(new URL("/api/db-test", base))).json()).result[0].database_name, "TDK_POS_TEST");
  let [insert] = await db.execute("INSERT INTO staff (staff_code,name,role,is_active,admin_enabled) VALUES (?,?,'MANAGER',1,1)", [tag, tag]); staffId = Number(insert.insertId);
  [insert] = await db.execute("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,8,1)", [tag]); tableId = Number(insert.insertId);
  [insert] = await db.execute("INSERT INTO qr_codes (identifier,management_number,target_type,status,created_by_staff_id) VALUES (?,?,'TABLE_ORDER','IN_USE',?)", [identifier, tag, staffId]); codeId = Number(insert.insertId);
  await db.execute("INSERT INTO qr_table_links (qr_code_id,table_id,assigned_by_staff_id) VALUES (?,?,?)", [codeId, tableId, staffId]);
  [insert] = await db.execute("INSERT INTO table_sessions (table_id,status,session_kind,opened_by_staff_id) VALUES (?,'OPEN','DINE_IN',?)", [tableId, staffId]); visitId = Number(insert.insertId);
  const scan = await fetch(new URL(`/tdkqrs/${identifier}`, base), { redirect: "manual" }); assert.equal(scan.status, 302);
  const destinationUrl = new URL(scan.headers.get("location"),base);console.log("TEST QR scan redirect",destinationUrl.origin,destinationUrl.pathname);
  const cookie = scan.headers.get("set-cookie")?.split(";")[0]; assert.ok(/^tdkon_qr_session=/.test(cookie ?? ""));
  const policy = await (await fetch(new URL("/api/qr/order-auth", base), { headers: { cookie } })).json();
  console.log("TEST order availability", JSON.stringify({ allowed: policy.availability?.allowed, reason: policy.availability?.reason, authEnabled: policy.authEnabled, authUnavailable: policy.authUnavailable }));
  const initialPage = await fetch(new URL('/qrorder', base), { headers: { cookie }, signal: AbortSignal.timeout(60000) });
  assert.equal(initialPage.status, 200, "authenticated TEST home page preflight");
  const qrCatalog = await (await fetch(new URL("/api/qr/menu-catalog", base))).json();
  assert.equal(qrCatalog.success, true, "TEST QR catalog with promotion names");
  const [targetPromotionRows] = await db.execute("SELECT p.promotion_id promotionId,p.menu_id menuId FROM promotions p JOIN menus m ON m.menu_id=p.menu_id WHERE m.pos_name=? AND p.kind='N_PLUS_M' AND p.enabled=1 ORDER BY p.promotion_id", ["도시락김"]);
  const targetPromotion = qrCatalog.promotions?.find(promotion => promotion.promotionId === Number(targetPromotionRows[0]?.promotionId));
  assert.ok(targetPromotion, "active lunch-seaweed promotion appears in the TEST QR catalog");
  assert.ok(["en", "ja", "zh-CN", "zh-TW"].every(locale => targetPromotion.nameTranslations?.[locale]), "TEST promotion name translations are present in the catalog");
  const initialScanMode = process.argv.includes("--initial-scan");
  await withPromotionChrome({ base, cookie: initialScanMode ? undefined : cookie, commandTimeoutMs: 60000, viewport: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true } }, async ({ navigate, wait, evaluate, setViewport, screenshot, send }) => {
    const coordinates = backdrop => `(() => {const h=document.querySelector('[data-qr-fixed-hero]').getBoundingClientRect(),t=document.querySelector('[data-qr-menu-background-anchor="title"]').getBoundingClientRect(),b=document.querySelector(${JSON.stringify(backdrop)}).getBoundingClientRect(),title=document.querySelector('[data-qr-menu-background-anchor="title"]'),point=document.elementFromPoint(t.left+t.width/2,t.bottom-2);return {heroTop:h.top,heroHeight:h.height,heroCenter:h.top+h.height/2,titleTop:t.top,titleHeight:t.height,titleCenter:t.top+t.height/2,backgroundTop:b.top,shadow:getComputedStyle(title).boxShadow,radius:getComputedStyle(title).borderRadius,titleAboveBackdrop:title.contains(point),scrollY:window.scrollY}})()`;
    const collectVisitor=async()=>{
      const response=await send("Network.getCookies",{urls:[new URL('/api/qr/cart-events',base).href]}).catch(()=>null);
      const visitor=response?.cookies.find(c=>c.name==='tdkon_qr_visit');if(visitor)visitorHashes.add(createHash('sha256').update(decodeURIComponent(visitor.value)).digest('hex'));
    };
    try {
    if (initialScanMode) {
      const baseline = process.argv.includes("--baseline");
      const failures = [];
      const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
      const capture = async label => {
        await evaluate(`document.querySelectorAll('nextjs-portal').forEach(e=>e.style.visibility='hidden')`);
        await screenshot(`.codex-backups/qr-first-scan-${baseline ? 'before' : 'after'}-${label}.png`);
      };
      await send("Page.enable");
      const traceSource = `(()=>{
        if(window.__releaseQrResponses)return;
        window.__qrPositionTrace=[];const trace=(event,extra={})=>{const h=document.querySelector('[data-qr-fixed-hero]'),t=document.querySelector('[data-qr-menu-background-anchor="title"]');if(!h||!t)return;const r=h.getBoundingClientRect(),q=t.getBoundingClientRect();window.__qrPositionTrace.push({event,at:Math.round(performance.now()),y:scrollY,hero:r.height,title:q.height,titleTop:q.top,ready:document.readyState,restoration:history.scrollRestoration,...extra});};
        const scroll=window.scrollTo.bind(window); window.scrollTo=(...args)=>{trace('scrollTo',{requested:typeof args[0]==='object'?args[0].top:args[1],caller:new Error().stack?.split(String.fromCharCode(10)).slice(2,4).join(' ')});scroll(...args);trace('applied')};
        addEventListener('scroll',()=>trace('scroll'),{passive:true}); addEventListener('pageshow',()=>trace('pageshow'));document.addEventListener('visibilitychange',()=>trace(document.visibilityState));
        let release;const gate=new Promise(r=>release=r);window.__releaseQrResponses=release;
        const original=window.fetch.bind(window);window.fetch=async(...args)=>{const response=await original(...args);const path=new URL(typeof args[0]==='string'?args[0]:args[0].url,location.href).pathname;if(location.pathname==='/qrorder/order'&&['/api/qr/menu-catalog','/api/qr/table-orders','/api/qr/order-auth','/api/qr/content'].includes(path)){trace('response-held',{path});await gate;trace('response-release',{path});}return response};
        const interval=window.setInterval.bind(window);window.setInterval=(fn,ms,...args)=>{if(ms===30000&&typeof fn==='function')window.__qrAdvanceTitleTime=value=>{const originalNow=Date.now;Date.now=()=>Date.parse(value);try{fn(...args)}finally{Date.now=originalNow}};return interval(fn,ms,...args)};
      })()`;
      new Function(traceSource);
      let traceScriptId;
      const geometry=coordinates("[data-qr-menu-backdrop]");
      const measure=async(label,{expectCenter=true}={})=>{
        const result=await evaluate(geometry);
        const error=Math.max(Math.abs(result.heroCenter-result.titleCenter),Math.abs(result.titleCenter-result.backgroundTop));
        const title=await evaluate(`document.querySelector('[data-qr-menu-background-anchor="title"]').innerText`);
        console.log(label,JSON.stringify({...result,error,title}));
        if(expectCenter&&error>1){failures.push(label);console.log("TRACE",JSON.stringify(await evaluate("window.__qrPositionTrace.slice(-24)")));}
        return result;
      };
      const ready=`location.pathname==='/qrorder/order'&&!!document.querySelector('[data-qr-menu-backdrop]')&&!!document.querySelector('[data-qr-fixed-hero]')`;
      const catalogReady=`!!document.querySelector('[data-qr-menu-page] article')`;
      try {
        for(const width of [360,390,430]) {
          await collectVisitor();
          await navigate("about:blank");
          await send("Network.clearBrowserCookies");
          await send("Storage.clearDataForOrigin",{origin:base.origin,storageTypes:"local_storage"});
          await setViewport({width,height:844,deviceScaleFactor:1,mobile:true});
          if(traceScriptId)await send("Page.removeScriptToEvaluateOnNewDocument",{identifier:traceScriptId});
          traceScriptId=(await send("Page.addScriptToEvaluateOnNewDocument", {source:traceSource})).identifier;
          await send("Network.emulateNetworkConditions",{offline:false,latency:120,downloadThroughput:1500000,uploadThroughput:1000000,connectionType:"cellular4g"});
          const freshScan=await fetch(new URL(`/tdkqrs/${identifier}`,base),{redirect:"manual"});assert.equal(freshScan.status,302);
          const freshCookie=freshScan.headers.get("set-cookie")?.split(";")[0];assert.ok(/^tdkon_qr_session=/.test(freshCookie??""));
          const freshDestination=new URL(freshScan.headers.get("location"),base);assert.equal(freshDestination.pathname,"/qrorder/order");
          if(freshDestination.origin===base.origin)await navigate(`/tdkqrs/${identifier}`);
          else {
            assert.ok(["0.0.0.0","127.0.0.1","localhost","[::]"].includes(freshDestination.hostname),"only local TEST bind address normalization");
            await send("Network.setCookies",{cookies:[{url:base.origin,name:"tdkon_qr_session",value:freshCookie.slice(freshCookie.indexOf("=")+1),httpOnly:true}]});
            await navigate(freshDestination.pathname);
          }
          await wait(`(${ready}) && typeof window.__releaseQrResponses==='function'`,`cold scan ${width}`);await delay(350);
          await measure(`COLD SCAN SHELL ${width}`);
          await setViewport({width,height:730,deviceScaleFactor:1,mobile:true});await delay(150);
          await setViewport({width,height:844,deviceScaleFactor:1,mobile:true});await delay(200);
          await measure(`COLD SCAN VIEWPORT CHANGE ${width}`);
          await evaluate("window.__releaseQrResponses()");await wait(catalogReady,`cold catalog ${width}`);await delay(400);
          await measure(`COLD SCAN LOADED ${width}`);
          if(width===390)await capture("cold-390");
          await send("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
        }
        await evaluate("window.scrollTo(0,0)");await delay(200);
        const {targetId}=await send("Target.createTarget",{url:"about:blank"});
        try {
          await wait("document.visibilityState==='hidden'","real background tab");await send("Page.bringToFront");await wait("document.visibilityState==='visible'","real foreground tab");await delay(350);
          await measure("ORDER TAB RETURN 430");await capture("tab-430");
        }finally{await send("Target.closeTarget",{targetId});}
        await evaluate("window.scrollTo(0,0);window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'))");await delay(250);
        await measure("ORDER BLUR FOCUS RETURN 430");
        await send("Page.reload");await wait(ready,"reload order");await delay(200);await evaluate("window.__releaseQrResponses()");await wait(catalogReady,"reload catalog");await delay(350);await measure("ORDER RELOAD 430");
        if(!baseline) {
          const actualCookie=async()=>{
            const {cookies}=await send("Network.getCookies",{urls:[base.origin]});
            const session=cookies.find(c=>c.name==='tdkon_qr_session');assert.ok(session);return `${session.name}=${session.value}`;
          };
          const rescan=async()=>{
            const old=await actualCookie();
            const response=await fetch(new URL(`/tdkqrs/${identifier}`,base),{redirect:"manual",headers:{cookie:old}});assert.equal(response.status,302);
            const url=new URL(response.headers.get('location'),base);assert.equal(url.pathname,"/qrorder/order");
            assert.ok(["0.0.0.0","127.0.0.1","localhost","[::]"].includes(url.hostname));
            const renewed=response.headers.get('set-cookie')?.split(';')[0];
            if(renewed)await send("Network.setCookies",{cookies:[{url:base.origin,name:"tdkon_qr_session",value:renewed.slice(renewed.indexOf('=')+1),httpOnly:true}]});
            await navigate(url.pathname);await wait(`(${ready})&&typeof window.__releaseQrResponses==='function'`,"authenticated rescan");
            return {old,renewed};
          };
          const reused=await rescan();assert.equal(reused.renewed,undefined,"existing authenticated session reused");
          await delay(250);await measure("ORDER REUSED SCAN SHELL 430");
          await send("Input.dispatchMouseEvent",{type:"mouseWheel",x:140,y:400,deltaX:0,deltaY:-500});
          await wait("window.scrollY<=1","manual scroll to lowest position while loading");
          await setViewport({width:430,height:760,deviceScaleFactor:1,mobile:true});await delay(120);
          await setViewport({width:430,height:844,deviceScaleFactor:1,mobile:true});await delay(150);
          await evaluate("window.__releaseQrResponses()");await wait(catalogReady,"manual-scroll catalog loaded");await delay(300);
          const userLower=await measure("USER SCROLL DURING LOAD 430",{expectCenter:false});
          assert.ok(userLower.scrollY<=1&&Math.abs(userLower.titleTop-userLower.heroHeight)<=1,"user position preserved through late catalog and viewport changes");
          await evaluate("window.scrollTo(0,900);window.dispatchEvent(new Event('focus'))");await delay(5500);
          assert.ok(Math.abs(await evaluate("window.scrollY")-900)<=1,"ordinary focus and polling preserve user scroll");
          const hash=createHash('sha256').update((await actualCookie()).split('=')[1]).digest('hex');
          const [aged]=await db.execute("UPDATE qr_sessions SET created_at=DATE_SUB(CURRENT_TIMESTAMP,INTERVAL 7 HOUR) WHERE table_id=? AND token_hash=? AND session_id IS NULL",[tableId,hash]);assert.equal(aged.affectedRows,1);
          await wait(`[...document.querySelectorAll('main p[role="status"]')].some(p=>/QR|스캔/.test(p.textContent))`,"order authentication expiry message");
          await delay(250);await measure("ORDER AUTH EXPIRY 430");
          await evaluate("window.scrollTo(0,0)");await delay(5500);assert.ok(await evaluate("window.scrollY<=1"),"repeated expired polling does not reset position");
          const rescanned=await rescan();assert.ok(rescanned.renewed,"expired token replaced by actual scan");
          await evaluate("window.__releaseQrResponses()");await wait(catalogReady,"rescanned catalog loaded");await delay(250);await measure("ORDER AFTER AUTH RESCAN 430");
          const titleResponse=await fetch(new URL('/api/qr/title',base));assert.equal(titleResponse.status,200);
          const realTitle=await titleResponse.json();
          const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(realTitle.serverNow));
          const weekday=new Date(`${date}T00:00:00Z`).getUTCDay();
          const hours=realTitle.specialHours.find(x=>x.date===date)?.hours??realTitle.weekly[weekday];
          if(hours?.openTime&&!hours.closed) {
            const open=hours.openTime.split(':').map(Number);const minute=open[0]*60+open[1]+10;
            const time=`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
            await wait("typeof window.__qrAdvanceTitleTime==='function'","actual business title timer");
            await evaluate(`window.__qrAdvanceTitleTime(${JSON.stringify(`${date}T${time}:00+09:00`)})`);
            await wait(`document.querySelector('[data-qr-menu-background-anchor="title"]').innerText.includes('영업 중')`,"actual TEST schedule at simulated opening time");
            await measure("ACTUAL TEST SCHEDULE OPEN (TITLE CLOCK ONLY) 430");
          } else console.log("SKIP actual title open time: TEST has no scheduled opening today");
          await setViewport({width:390,height:844,deviceScaleFactor:1,mobile:true});
          for(const locale of ['en','ja','zh-CN','zh-TW','ko']) {
            await evaluate(`localStorage.setItem('tdkon:qr-locale:v1',${JSON.stringify(locale)})`);
            await send("Page.reload");await wait(`(${ready})&&document.documentElement.lang===${JSON.stringify(locale)}&&typeof window.__releaseQrResponses==='function'`,"entry in saved customer language");
            await evaluate("window.__releaseQrResponses()");await wait(catalogReady,"localized catalog loaded");await delay(250);
            await measure(`ORDER INITIAL LOCALE ${locale} 390`);
          }
        }
        console.log("QR INITIAL ALIGNMENT FAILURES",JSON.stringify(failures));
        assert.deepEqual(failures,[],"initial QR entry and activation must align centers");
      }finally{await collectVisitor();}
      return;
    }
    if (process.argv.includes("--auth-expiry")) {
      const expired = "인증 시간이 만료되었습니다.";
      const required = "테이블 QR을 스캔해 주세요.";
      const empty = "아직 주문내역이 없습니다.";
      const scanPath = `/tdkqrs/${identifier}`;
      const widths = [360, 390, 430];
      const failures = [];
      const measure = async (label, message) => {
        await wait(`document.readyState === 'complete' && !!document.querySelector('[data-qr-fixed-hero]') && !!document.querySelector('[data-qr-history-backdrop]') &&
          [...document.querySelectorAll('main p')].some(p => p.textContent.trim() === ${JSON.stringify(message)})`, label);
        await new Promise(resolve => setTimeout(resolve, 350));
        const reading = await evaluate(`(() => {
          const rects = ${coordinates("[data-qr-history-backdrop]")};
          const scroller = document.scrollingElement;
          const panelTop = document.querySelector('[data-qr-content-start]').getBoundingClientRect().top;
          const targetScrollTop = Math.max(0, scroller.scrollTop + panelTop + rects.titleHeight / 2 - rects.heroCenter);
          const { scrollTop, scrollHeight, clientHeight } = scroller;
          return { ...rects, scroller: scroller.tagName, targetScrollTop, scrollTop, scrollHeight, clientHeight, maxScrollTop: scrollHeight - clientHeight };
        })()`);
        console.log(label, JSON.stringify(reading));
        if (Math.max(Math.abs(reading.heroCenter - reading.titleCenter), Math.abs(reading.titleCenter - reading.backgroundTop),
          Math.abs(reading.targetScrollTop - reading.scrollTop)) > 1 || reading.targetScrollTop > reading.maxScrollTop + 1
          || reading.shadow === "none" || !reading.titleAboveBackdrop) failures.push(label);
        return reading;
      };
      const viewport = width => setViewport({ width, height: 844, deviceScaleFactor: 1, mobile: true });
      for (const width of widths) {
        await viewport(width);
        await navigate("/qrorder");
        await measure(`AUTHENTICATED EMPTY ${width}`, empty);
      }
      await send("Page.reload");
      await measure("AUTHENTICATED F5 430", empty);
      await evaluate("window.scrollTo(0, 0)");
      const tokenHash = createHash("sha256").update(cookie.slice(cookie.indexOf("=") + 1)).digest("hex");
      const [aged] = await db.execute("UPDATE qr_sessions SET created_at=DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 7 HOUR) WHERE table_id=? AND token_hash=? AND session_id IS NULL", [tableId, tokenHash]);
      assert.equal(aged.affectedRows, 1, "age only the scanned synthetic test session");
      const expiryResponse = await fetch(new URL("/api/qr/table-orders", base), { headers: { cookie } });
      assert.equal(expiryResponse.status, 401);
      assert.equal((await expiryResponse.json()).code, "AUTH_EXPIRED");
      const afterExpiry = await measure("POLL TRANSITION TO EXPIRED 430", expired);
      await evaluate(`window.scrollTo(0, ${afterExpiry.scrollTop + 50}); window.dispatchEvent(new Event("focus"))`);
      const expiryScroll = await evaluate("window.scrollY");
      assert.ok(expiryScroll > afterExpiry.scrollTop + 40);
      await new Promise(resolve => setTimeout(resolve, 5500));
      assert.ok(Math.abs(await evaluate("window.scrollY") - expiryScroll) <= 1, "expired polling and focus must preserve scroll");
      for (const width of widths) {
        await viewport(width);
        await navigate("/qrorder");
        await measure(`EXPIRED ENTRY ${width}`, expired);
        await evaluate("window.scrollTo(0, 0)");
        await send("Page.reload");
        await measure(`EXPIRED F5 ${width}`, expired);
      }
      await evaluate("window.scrollTo(0, 0)");
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      try {
        await wait(`document.visibilityState === 'hidden'`, "background expired QR tab");
        await send("Page.bringToFront");
        await wait(`document.visibilityState === 'visible'`, "foreground expired QR tab");
        await measure("EXPIRED TAB RETURN 430", expired);
      } finally {
        await send("Target.closeTarget", { targetId });
      }
      await send("Network.deleteCookies", { name: "tdkon_qr_session", url: base.origin });
      for (const width of widths) {
        await viewport(width);
        await navigate("/qrorder");
        await measure(`RESCAN REQUIRED ${width}`, required);
      }
      const rescanned = await fetch(new URL(scanPath,base),{redirect:"manual"});assert.equal(rescanned.status,302);
      const rescanDestination = new URL(rescanned.headers.get("location"),base);assert.equal(rescanDestination.pathname,"/qrorder/order");
      const rescanCookie = rescanned.headers.get("set-cookie")?.split(";")[0];assert.ok(/^tdkon_qr_session=/.test(rescanCookie??""));
      assert.ok(["0.0.0.0","127.0.0.1","localhost","[::]"].includes(rescanDestination.hostname));
      await send("Network.setCookies",{cookies:[{url:base.origin,name:"tdkon_qr_session",value:rescanCookie.slice(rescanCookie.indexOf("=")+1),httpOnly:true}]});
      await navigate(rescanDestination.pathname);
      await wait(`location.pathname === '/qrorder/order' && !!document.querySelector('[data-qr-bottom-nav]')`, "real QR rescan");
      for (const width of widths) {
        await viewport(width);
        await navigate("/qrorder");
        await measure(`AUTHENTICATED AFTER RESCAN ${width}`, empty);
      }
      assert.deepEqual(failures, [], "QR history initial alignment by access state");
      return;
    }
    const inspect = async (screen, backdrop) => {
      await navigate(screen);
      await wait(`document.readyState==='complete' && !!document.querySelector('[data-qr-fixed-hero]') && !!document.querySelector('[data-qr-menu-background-anchor="title"]') && !!document.querySelector(${JSON.stringify(backdrop)})`, `${screen} layout`);
      await new Promise(resolve => setTimeout(resolve, 1000));
      const initial = await evaluate(coordinates(backdrop));
      console.log(`${screen} INITIAL`, JSON.stringify(initial));
      assert.ok(Math.abs(initial.heroCenter - initial.titleCenter) <= 1, `${screen} initial image/title center`);
      assert.ok(Math.abs(initial.titleCenter - initial.backgroundTop) <= 1, `${screen} initial backdrop center`);
      assert.notEqual(initial.shadow, "none");
      assert.ok(parseFloat(initial.radius) > 0); assert.equal(initial.titleAboveBackdrop, true);
      await evaluate(`window.scrollTo(0,${initial.scrollY + 35})`);
      await new Promise(resolve => setTimeout(resolve, 250));
      const middle = await evaluate(coordinates(backdrop));
      console.log(`${screen} MIDDLE`, JSON.stringify(middle));
      assert.ok(Math.abs(middle.titleCenter - middle.backgroundTop) <= 1, `${screen} moving backdrop center`);
      return initial;
    };
    const homeInitial = await inspect("/qrorder", "[data-qr-history-backdrop]");
    await evaluate(`window.scrollTo(0,${homeInitial.scrollY})`); await new Promise(resolve => setTimeout(resolve, 200));
    await setViewport({ width: 430, height: 820, deviceScaleFactor: 1, mobile: true }); await new Promise(resolve => setTimeout(resolve, 500));
    const homeResized = await evaluate(coordinates("[data-qr-history-backdrop]"));
    console.log("HOME RESIZED", JSON.stringify(homeResized));
    assert.ok(Math.abs(homeResized.heroCenter - homeResized.titleCenter) <= 1); assert.ok(Math.abs(homeResized.titleCenter - homeResized.backgroundTop) <= 1);
    await setViewport({ width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await new Promise(resolve => setTimeout(resolve, 500));
    await evaluate("window.scrollTo(0,800)"); await new Promise(resolve => setTimeout(resolve, 250));
    const homeSticky = await evaluate(`(() => {const t=document.querySelector('[data-qr-menu-background-anchor="title"]').getBoundingClientRect();return {top:t.top,scrollY:window.scrollY}})()`);
    console.log("HOME STICKY", JSON.stringify(homeSticky)); assert.ok(Math.abs(homeSticky.top) <= 1);
    await new Promise(resolve => setTimeout(resolve, 5500));
    assert.ok(Math.abs((await evaluate("window.scrollY")) - homeSticky.scrollY) < 2, "home refresh must not reset scroll");
    await inspect("/qrorder/order", "[data-qr-menu-backdrop]");
    if (process.env.QR_CENTER_SCREENSHOT) await screenshot(process.env.QR_CENTER_SCREENSHOT);
    await wait(`!!document.querySelector('[data-qr-header]') && !!document.querySelector('[data-qr-menu-page]')`, "category and menu");
    await evaluate("window.scrollTo(0,0)");
    await new Promise(resolve => setTimeout(resolve, 200));
    const lower = await evaluate(coordinates("[data-qr-menu-backdrop]"));
    console.log("ORDER MAX DOWN", JSON.stringify(lower));
    assert.ok(Math.abs(lower.titleTop - (lower.heroTop + lower.heroHeight)) <= 1, "lower limit aligns title top and hero bottom");
    assert.ok(Math.abs(lower.titleCenter - lower.backgroundTop) <= 1, "background stays attached at lower limit");
    const touchX = 5, touchY = Math.min(700, lower.titleTop + lower.titleHeight + 20);
    await send("Input.dispatchTouchEvent", {type:"touchStart",touchPoints:[{x:touchX,y:touchY,id:1}]});
    await send("Input.dispatchTouchEvent", {type:"touchMove",touchPoints:[{x:touchX,y:touchY+80,id:1}]});
    await new Promise(resolve => setTimeout(resolve, 120));
    const pulled = await evaluate(coordinates("[data-qr-menu-backdrop]"));
    console.log("ORDER LOWER PULL", JSON.stringify(pulled));
    assert.ok(pulled.titleTop <= pulled.heroTop + pulled.heroHeight + 1, "pull must not move the title below the hero");
    await send("Input.dispatchTouchEvent", {type:"touchEnd",touchPoints:[]});
    await evaluate("window.scrollTo(0,1000)"); await new Promise(resolve => setTimeout(resolve, 250));
    const first = await evaluate(`(() => {const c=document.querySelector('[data-qr-header]'),rect=c.getBoundingClientRect();return {scroll:window.scrollY,title:document.querySelector('[data-qr-menu-background-anchor="title"]').getBoundingClientRect().bottom,category:rect.top,menu:document.querySelector('[data-qr-menu-page]').getBoundingClientRect().top,background:getComputedStyle(c).backgroundColor,onTop:c.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2))}})()`);
    await evaluate("window.scrollBy(0,180)"); await new Promise(resolve => setTimeout(resolve, 250));
    const second = await evaluate(`(() => ({scroll:window.scrollY,category:document.querySelector('[data-qr-header]').getBoundingClientRect().top,menu:document.querySelector('[data-qr-menu-page]').getBoundingClientRect().top}))()`);
    console.log("ORDER STICKY", JSON.stringify({ first, second }));
    assert.ok(first.title <= 0); assert.ok(Math.abs(first.category) <= 1); assert.equal(first.background, "rgb(255, 255, 255)"); assert.equal(first.onTop, true); assert.ok(Math.abs(second.category - first.category) <= 1); assert.ok(second.scroll > first.scroll && second.menu < first.menu);
    await new Promise(resolve => setTimeout(resolve, 5500));
    assert.ok(Math.abs((await evaluate("window.scrollY")) - second.scroll) < 2, "refresh must not reset scroll");
    const categoryCount = await evaluate(`document.querySelectorAll('[data-qr-header] nav button').length`);
    if (categoryCount > 1) {
      await evaluate(`document.querySelectorAll('[data-qr-header] nav button')[1].click()`);
      await wait(`document.querySelectorAll('[data-qr-header] nav button')[1].getAttribute('aria-pressed')==='true'`, "category selection");
      // The selected category updates before its 1.2-second programmatic scroll settles.
      await new Promise(resolve => setTimeout(resolve, 1300));
      console.log("PASS category selection");
    } else console.log("SKIP category selection: fewer than two categories");
    const cartButton = `document.querySelector('[data-qr-cart-sheet] button[aria-expanded]')`;
    const languageButton = `document.querySelector('[data-qr-bottom-nav] > button:nth-child(3)')`;
    const openCart = async () => {
      await evaluate(`(${cartButton}).click()`);
      await wait(`(${cartButton})?.getAttribute('aria-expanded')==='true'`, "open cart");
    };
    const openLanguage = async () => {
      await evaluate(`(${languageButton}).click()`);
      await wait(`!!document.querySelector('[aria-labelledby="qr-language-title"]')`, "language dialog");
    };
    const selectLocale = async locale => {
      const optionIndex = ({ ko: 1, en: 2, ja: 3, "zh-CN": 4, "zh-TW": 5 })[locale];
      await evaluate(`document.querySelector('[aria-labelledby="qr-language-title"] li:nth-child(${optionIndex}) button').click()`);
      await wait(`document.documentElement.lang===${JSON.stringify(locale)} && !document.querySelector('[aria-labelledby="qr-language-title"]')`, `locale ${locale} applies and closes language dialog`);
      await wait(`(${cartButton})?.getAttribute('aria-expanded')==='false'`, `locale ${locale} closes cart`);
    };
    const viewPosition = () => evaluate(`(() => {const header=document.querySelector('[data-qr-header]'),nav=header?.querySelector('nav'),headerBottom=Math.max(0,Math.min(innerHeight,header?.getBoundingClientRect().bottom??0)),row=[...document.querySelectorAll('[data-qr-menu-page] [data-qr-menu-id]')].find(item=>item.getBoundingClientRect().bottom>headerBottom+1&&item.getBoundingClientRect().top<innerHeight);return {menuId:row?.dataset.qrMenuId??null,menuTop:row?.getBoundingClientRect().top??null,categoryId:nav?.querySelector('[aria-pressed="true"]')?.dataset.qrCategoryTab??null,categoryScrollLeft:nav?.scrollLeft??0,headerTop:header?.getBoundingClientRect().top??null,stuck:header?.dataset.qrStuck??null,scrollY:window.scrollY,maxScroll:document.documentElement.scrollHeight-innerHeight}})()`);
    const assertViewPosition = async before => {
      await new Promise(resolve => setTimeout(resolve, 700));
      const after = await viewPosition();
      console.log("CART LANGUAGE VIEW", JSON.stringify({ before, after }));
      const anchorTop = await evaluate(`document.querySelector('[data-qr-menu-id="${before.menuId}"]')?.getBoundingClientRect().top ?? null`);
      assert.notEqual(anchorTop, null, "the original menu remains in the catalog");
      assert.ok(Math.abs(anchorTop - before.menuTop) <= 2, `menu anchor stays in place (${before.menuTop} -> ${anchorTop})`);
      assert.equal(after.categoryId, before.categoryId, "selected category is retained");
      assert.ok(after.categoryScrollLeft >= 0, "category strip remains scrollable after localized labels resize");
      assert.equal(after.stuck, before.stuck, "sticky category header state is retained");
    };
    const assertPromotionLabel = async locale => {
      const expected = locale === "ko" ? targetPromotion.name : targetPromotion.nameTranslations?.[locale] || targetPromotion.name;
      const actual = await evaluate(`document.querySelector('[data-qr-menu-id="${targetPromotion.menuId}"] [data-qr-promotion-id="${targetPromotion.promotionId}"]')?.textContent?.trim() ?? null`);
      assert.equal(actual, expected, `active promotion label follows ${locale} in the menu list`);
    };

    await setViewport({ width: 360, height: 844, deviceScaleFactor: 1, mobile: true });
    await evaluate("window.scrollTo(0,document.documentElement.scrollHeight)");
    await new Promise(resolve => setTimeout(resolve, 250));
    await openCart();
    const cancelledLocale = await evaluate("document.documentElement.lang");
    await openLanguage();
    await evaluate(`document.querySelector('[aria-labelledby="qr-language-title"]').parentElement.click()`);
    await wait(`!document.querySelector('[aria-labelledby="qr-language-title"]') && (${cartButton})?.getAttribute('aria-expanded')==='true'`, "language cancel leaves the cart open");
    assert.equal(await evaluate("document.documentElement.lang"), cancelledLocale, "cancel keeps the previous locale");
    await openLanguage();
    const sameLocalePosition = await viewPosition();
    await evaluate(`document.querySelector('[aria-labelledby="qr-language-title"] button[aria-pressed="true"]').click()`);
    await wait(`!document.querySelector('[aria-labelledby="qr-language-title"]') && (${cartButton})?.getAttribute('aria-expanded')==='false'`, "same-language selection closes cart");
    await assertViewPosition(sameLocalePosition);
    await assertPromotionLabel(await evaluate("document.documentElement.lang"));
    if (await evaluate("document.documentElement.lang !== 'ko'")) {
      await openCart(); await openLanguage();
      const koreanPosition = await viewPosition();
      await selectLocale("ko"); await assertViewPosition(koreanPosition);
    }
    for (const [width, locales] of [[360, ["en", "ja"]], [390, ["zh-CN", "zh-TW"]], [430, ["ko", "ko"]]]) {
      await setViewport({ width, height: 844, deviceScaleFactor: 1, mobile: true });
      await evaluate(width === 390 ? "window.scrollTo(0,800)" : "window.scrollTo(0,document.documentElement.scrollHeight)");
      await new Promise(resolve => setTimeout(resolve, 250));
      for (const locale of locales) {
        await openCart();
        const beforeLanguage = await viewPosition();
        await openLanguage();
        await selectLocale(locale);
        await assertViewPosition(beforeLanguage);
        await assertPromotionLabel(locale);
      }
    }
    console.log("PASS TEST QR language return: cancel retains cart; same and changed locale close both overlays and restore category/menu/scroll at 360/390/430px");
    const checkHomeActivation = async label => {
      await wait(`location.pathname === '/qrorder' && !!document.querySelector('[data-qr-history-backdrop]')`, label);
      await new Promise(resolve => setTimeout(resolve, 400));
      const result = await evaluate(coordinates("[data-qr-history-backdrop]"));
      console.log(label, JSON.stringify(result));
      assert.ok(Math.abs(result.heroCenter - result.titleCenter) <= 1, label);
      assert.ok(Math.abs(result.titleCenter - result.backgroundTop) <= 1, label);
      return result;
    };
    const returnFromOrder = async () => {
      await evaluate("window.scrollTo(0,900)");
      await evaluate(`document.querySelector('[data-qr-cart-sheet] button[aria-expanded="false"]').click()`);
      await wait(`document.querySelector('[data-qr-cart-sheet] button[aria-expanded="true"]') && document.querySelector('[data-qr-bottom-nav] > button:first-child')?.disabled === false`, "cart home button");
      await evaluate(`document.querySelector('[data-qr-bottom-nav] > button:first-child').click()`);
    };
    await returnFromOrder();
    const returned = await checkHomeActivation("ORDER TO HOME");
    for (let i = 0; i < 2; i++) {
      await evaluate(`window.scrollBy(0,90); document.querySelector('[data-qr-bottom-nav] a[href="/qrorder/order"]').click()`);
      await wait(`location.pathname === '/qrorder/order' && !!document.querySelector('[data-qr-cart-sheet]')`, "order navigation");
      await new Promise(resolve=>setTimeout(resolve,250));
      const toOrder=await evaluate(coordinates("[data-qr-menu-backdrop]"));
      console.log("HOME TO ORDER",JSON.stringify(toOrder));
      assert.ok(Math.abs(toOrder.heroCenter-toOrder.titleCenter)<=1&&Math.abs(toOrder.titleCenter-toOrder.backgroundTop)<=1,"history to order center");
      await returnFromOrder();
      await checkHomeActivation(`REPEAT RETURN ${i + 1}`);
    }
    await evaluate(`window.scrollBy(0,80); document.querySelector('[data-qr-bottom-nav] a[href="/qrorder/order"]').click()`);
    await wait(`location.pathname === '/qrorder/order' && !!document.querySelector('[data-qr-cart-sheet]')`, "order navigation before browser back");
    await evaluate("history.back()");
    await checkHomeActivation("BROWSER BACK TO HOME");
    await evaluate(`window.scrollTo(0,${returned.scrollY + 70}); document.querySelector('[data-qr-bottom-nav] > button:nth-child(2)').click()`);
    await wait(`!!document.querySelector('[role="dialog"] [data-webtoon-brand-header]')`, "webtoon list");
    await evaluate(`document.querySelector('[role="dialog"] nav button:first-child').click()`);
    await wait(`!document.querySelector('[role="dialog"] [data-webtoon-brand-header]')`, "close webtoon");
    const webtoonReturn = await checkHomeActivation("WEBTOON TO HOME");
    await evaluate(`window.scrollTo(0,${webtoonReturn.scrollY + 70}); window.dispatchEvent(new Event("focus"))`);
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.ok(Math.abs(await evaluate("window.scrollY") - webtoonReturn.scrollY) > 40, "focus alone must not reset home");
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    try {
      await wait(`document.visibilityState === "hidden"`, "background the QR tab");
      await send("Page.bringToFront");
      await wait(`document.visibilityState === "visible"`, "foreground the QR tab");
      await checkHomeActivation("TAB RETURN");
    } finally {
      await send("Target.closeTarget", { targetId });
    }
    if (process.argv.includes("--submit-test-order")) {
      assert.ok(policy.availability?.allowed && !policy.authUnavailable, "TEST ordering must already be available");
      const catalog = await (await fetch(new URL("/api/qr/menu-catalog", base))).json();
      const menu = catalog.menus.find(value => !value.isAdultOnly && !catalog.modifierGroups.some(group => group.menuId === value.menuId));
      assert.ok(menu, "TEST catalog needs a menu without modifiers");
      await evaluate(`document.querySelector('[data-qr-bottom-nav] a[href="/qrorder/order"]').click()`);
      const add = `[...document.querySelectorAll('[data-qr-menu-page] article button[aria-label]')].find(button => button.getAttribute('aria-label') === ${JSON.stringify(menu.name + " Add to cart")} || button.getAttribute('aria-label') === ${JSON.stringify(menu.name + " 장바구니에 담기")})`;
      await wait(`(${add})?.disabled === false`, "TEST menu ready");
      await evaluate(`(${add}).click(); window.scrollTo(0,900)`);
      await evaluate(`document.querySelector('[data-qr-cart-sheet] button[aria-expanded="false"]').click()`);
      await wait(`document.querySelector('[data-qr-bottom-nav] > button:last-child')?.disabled === false`, "TEST order submit enabled");
      if (policy.authEnabled) {
        [initialTvState] = (await db.query("SELECT * FROM tv_qr_auth_code_state WHERE state_id=1"))[0];
        assert.ok(initialTvState?.issuance_id === null && initialTvState.code === null, "TEST TV display must be idle");
      }
      await evaluate(`document.querySelector('[data-qr-bottom-nav] > button:last-child').click()`);
      await wait(`!!document.querySelector('#qr-visitor-dialog-title, #qr-order-auth-title') || location.pathname === '/qrorder'`, "visitor prompt or authentication");
      if (await evaluate(`!!document.querySelector('#qr-visitor-dialog-title')`)) {
        await evaluate(`document.querySelector('[aria-labelledby="qr-visitor-dialog-title"] button.bg-blue-600').click()`);
      }
      if (policy.authEnabled) {
        const keypad = `[...document.querySelectorAll('[aria-label="인증번호 숫자 키패드"] button:not(:disabled), [aria-label="Verification code keypad"] button:not(:disabled)')]`;
        await wait(`!!document.querySelector('#qr-order-auth-title') && ${keypad}.length >= 10`, "TEST TV verification keypad");
        const [[owned]] = await db.execute("SELECT s.issuance_id FROM tv_qr_auth_code_state s JOIN qr_order_auth_attempts a ON a.issuance_id=s.issuance_id WHERE s.state_id=1 AND a.table_id=?", [tableId]);
        assert.ok(owned, "TV code must belong to the TEST fixture request");
        const tv = await (await fetch(new URL("/api/tdktv/qr-auth-code", base))).json();
        assert.ok(tv.issuanceId === owned.issuance_id && /^\d{2}$/.test(tv.code ?? ""), "TEST TV code must be active and owned by this request");
        for (const digit of tv.code) await evaluate(`${keypad}.find(button => button.textContent.trim() === ${JSON.stringify(digit)}).click()`);
      }
      const submittedHome = await checkHomeActivation("AFTER TEST ORDER SUBMISSION");
      const [[order]] = await db.execute("SELECT COUNT(*) AS count FROM qr_orders o JOIN qr_sessions s ON s.qr_session_id=o.qr_session_id WHERE s.table_id=? AND o.status='PENDING'", [tableId]);
      assert.equal(Number(order.count), 1, "browser must submit one real TEST pending order");
      await evaluate(`window.scrollTo(0,${submittedHome.scrollY + 90})`);
      const afterScroll = await evaluate("window.scrollY");
      assert.ok(afterScroll - submittedHome.scrollY > 40);
      await evaluate(`document.querySelector('[data-qr-bottom-nav] > button:nth-child(3)').click()`);
      await wait(`!!document.querySelector('[aria-labelledby="qr-language-title"]')`, "home language dialog");
      await evaluate(`[...document.querySelector('[aria-labelledby="qr-language-title"]').querySelectorAll('button')].find(button=>button.textContent.includes('한국어')).click()`);
      await wait(`document.documentElement.lang === 'ko'`, "home language change");
      await new Promise(resolve => setTimeout(resolve, 5500));
      assert.ok(Math.abs((await evaluate("window.scrollY")) - afterScroll) < 2, "pending order refresh and home language must preserve scroll");
      console.log("PASS real TEST pending order, home language and polling preserve scroll");
    }
    } finally { await collectVisitor(); }
  });
} finally {
  if (tableId && process.argv.includes("--submit-test-order")) {
    if (initialTvState) {
      const [[attempt]] = await db.execute("SELECT issuance_id FROM qr_order_auth_attempts WHERE table_id=?", [tableId]);
      if (attempt) {
        await db.execute(`UPDATE tv_qr_auth_code_state SET issuance_id=?,code=?,issued_at=?,last_requested_at=?,expires_at=?,state_version=?,updated_at=?
          WHERE state_id=1 AND ((issuance_id=? AND state_version=?) OR (issuance_id IS NULL AND state_version=?))`,
        [initialTvState.issuance_id, initialTvState.code, initialTvState.issued_at, initialTvState.last_requested_at, initialTvState.expires_at, initialTvState.state_version, initialTvState.updated_at, attempt.issuance_id, Number(initialTvState.state_version) + 1, Number(initialTvState.state_version) + 2]);
      }
    }
    await db.execute("DELETE FROM qr_order_auth_attempts WHERE table_id=?", [tableId]);
    await db.execute("DELETE FROM qr_table_order_claims WHERE table_id=?", [tableId]);
    const [orders] = await db.execute("SELECT o.qr_order_id FROM qr_orders o JOIN qr_sessions s ON s.qr_session_id=o.qr_session_id WHERE s.table_id=? AND o.status='PENDING'", [tableId]);
    for (const order of orders) {
      await db.execute("DELETE FROM qr_order_item_options WHERE qr_order_item_id IN (SELECT qr_order_item_id FROM qr_order_items WHERE qr_order_id=?)", [order.qr_order_id]);
      await db.execute("DELETE FROM qr_order_items WHERE qr_order_id=?", [order.qr_order_id]);
      await db.execute("DELETE FROM qr_orders WHERE qr_order_id=? AND status='PENDING'", [order.qr_order_id]);
    }
  }
  if (tableId) {
    await db.execute("DELETE FROM qr_sessions WHERE table_id=?", [tableId]);
    if (visitId) await db.execute("DELETE FROM table_sessions WHERE session_id=? AND table_id=?", [visitId, tableId]);
    if (codeId) {
      await db.execute(`DELETE a FROM audit_logs a JOIN qr_codes q ON q.qr_code_id=a.entity_id
        WHERE a.entity_type='QR_CODE' AND q.qr_code_id=? AND q.identifier=?`, [codeId, identifier]);
      await db.execute("DELETE FROM qr_table_links WHERE qr_code_id=? AND table_id=?", [codeId, tableId]);
      await db.execute("DELETE FROM qr_codes WHERE qr_code_id=? AND identifier=?", [codeId, identifier]);
    }
    await db.execute("DELETE FROM dining_tables WHERE table_id=? AND table_no=?", [tableId, tag]);
  }
  if (staffId) await db.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
  for (const hash of visitorHashes) await db.execute("DELETE FROM qr_visit_sessions WHERE token_hash=? AND NOT EXISTS (SELECT 1 FROM qr_wait_orders WHERE qr_wait_orders.visitor_id=qr_visit_sessions.visitor_id)",[hash]);
  await db.end();
  console.log("Synthetic TEST QR fixtures cleaned up");
}
