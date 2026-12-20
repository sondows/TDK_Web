import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

// Called by the authenticated TEST notice/webtoon fixture runner. The existing
// catalog and promotion are only read; orders belong to its temporary table.
export async function verifyBottomNavigationBrowser({ base, cookie, qrCookie, tag, tableId, webtoonAsset, imageId, orderNoticeId, orderNoticeBody, verifyInitialPosition = false, db, call, expect, onTvState, onVisitorHash }) {
  const locales = [
    ["ko", "한국어", "선풍기", "홈", "TDK 웹툰", "언어선택", "주문하기", "주문전송"],
    ["en", "English", "Fan", "Home", "TDK Comics", "Language", "Order", "Send Order"],
    ["ja", "日本語", "扇風機", "ホーム", "TDK マンガ", "言語選択", "注文する", "注文送信"],
    ["zh-CN", "简体中文", "风扇", "首页", "TDK 漫画", "语言选择", "点餐", "提交订单"],
    ["zh-TW", "繁體中文", "電風扇", "首頁", "TDK 漫畫", "語言選擇", "點餐", "送出訂單"],
  ];
  const widths = [360, 390, 430];
  const nav = `document.querySelector('[data-qr-bottom-nav]')`;
  const cart = `document.querySelector('[data-qr-cart-sheet]')`;
  const orderMenu = `[...${nav}.children][3]`;
  const storageKey = `tdkon:qr-cart:v1:table:${tableId}`;
  const catalog = await call("/api/qr/menu-catalog", { cookie: qrCookie }); expect(catalog, 200, "catalog");
  const [promotions] = await db.query("SELECT menu_id,buy_quantity,reward_quantity FROM promotions WHERE enabled=1 AND kind='N_PLUS_M' AND (starts_at IS NULL OR starts_at<=NOW()) AND (ends_at IS NULL OR ends_at>NOW())");
  const promotion = promotions.find(row => catalog.data.menus.some(menu => menu.menuId === row.menu_id) && !catalog.data.modifierGroups.some(group => group.menuId === row.menu_id));
  assert.ok(promotion, "TEST needs an active quantity promotion for a visible menu without required options");
  const promoMenu = catalog.data.menus.find(menu => menu.menuId === promotion.menu_id);
  const optionMenu = catalog.data.menus.find(menu => menu.kdsKind === "POT" && catalog.data.modifierGroups.some(group => group.menuId === menu.menuId && group.source === "OPTION" && group.defaultOptionId != null));
  assert.ok(optionMenu, "TEST needs a visible menu with a configured choice");
  const policy = await call("/api/qr/order-auth", { cookie: qrCookie }); expect(policy, 200, "ordering policy");
  console.log("TEST order policy", JSON.stringify({allowed:policy.data.availability?.allowed,reason:policy.data.availability?.reason,authUnavailable:policy.data.authUnavailable,visitorInputAllowed:policy.data.visitorInputAllowed}));
  assert.ok(policy.data.availability?.allowed && !policy.data.authUnavailable && policy.data.visitorInputAllowed, "TEST needs current order and visitor input availability");

  await withPromotionChrome({ base, cookie: qrCookie, viewport: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, commandTimeoutMs: 55000 }, async ({ navigate, wait, evaluate, setViewport, send, screenshot }) => {
    const checkTitleCenter = async (screen, label) => {
      if (!verifyInitialPosition) return;
      const geometry=`(()=>{const h=document.querySelector('[data-qr-fixed-hero]')?.getBoundingClientRect(),t=document.querySelector('[data-qr-menu-background-anchor="title"]')?.getBoundingClientRect(),b=document.querySelector('${screen === "order" ? "[data-qr-menu-backdrop]" : "[data-qr-history-backdrop]"}')?.getBoundingClientRect();return h&&t&&b?{hero:h.top+h.height/2,title:t.top+t.height/2,background:b.top}:null})()`;
      await wait(`(()=>{const r=${geometry};return r&&Math.max(Math.abs(r.hero-r.title),Math.abs(r.title-r.background))<=1})()`,label);
      console.log(label,JSON.stringify(await evaluate(geometry)));
    };
    const openCart = async () => {
      await wait(`${cart}?.querySelector('button[aria-expanded="false"]')!==null && !!${cart}`, "closed cart handle");
      await evaluate(`${cart}.querySelector('button[aria-expanded="false"]').click()`);
      await wait(`!${nav}.inert && ${cart}.querySelector('button[aria-expanded="true"]') && Math.abs(${nav}.getBoundingClientRect().bottom-innerHeight)<=1`, "expanded cart and bottom menu");
      await sleep(350);
    };
    const closeCart = async () => {
      await evaluate(`${cart}.querySelector('button[aria-expanded="true"]').click()`);
      await wait(`${nav}.inert && ${nav}.getBoundingClientRect().top>=innerHeight-1`, "collapsed cart preserves hidden menu");
    };
    const chooseLanguage = async (locale, label, selector = `${nav}.children[2]`) => {
      if (await evaluate("document.documentElement.lang") === locale) return;
      await evaluate(`${selector}.click()`);
      await wait(`!!document.querySelector('[aria-labelledby="qr-language-title"]')`, "language selection");
      await evaluate(`[...document.querySelectorAll('[aria-labelledby="qr-language-title"] button')].find(b=>b.firstElementChild?.textContent===${JSON.stringify(label)}).click()`);
      await wait(`document.documentElement.lang===${JSON.stringify(locale)}`, "language applied");
    };
    const capture = async path => {
      // Keep the real TEST application visible; the Next development indicator
      // can otherwise obscure the first icon in a mobile screenshot.
      await evaluate(`document.querySelectorAll('nextjs-portal').forEach(e=>e.style.visibility='hidden')`);
      try { await screenshot(path); }
      finally { await evaluate(`document.querySelectorAll('nextjs-portal').forEach(e=>e.style.removeProperty('visibility'))`); }
    };
    const measure = () => evaluate(`(()=>{const n=${nav},r=n.getBoundingClientRect(),s=getComputedStyle(n);return {height:r.height,bottom:r.bottom,left:r.left,width:r.width,padding:parseFloat(s.paddingBottom),border:s.borderTopWidth,background:s.backgroundColor,overflow:document.documentElement.scrollWidth>innerWidth+1,buttons:[...n.children].map(b=>{const a=b.getBoundingClientRect(),i=b.querySelector('svg').getBoundingClientRect(),l=b.querySelector('span'),ls=getComputedStyle(l),lr=l.getBoundingClientRect();return {x:i.left+i.width/2,y:i.top+i.height/2,iconW:i.width,iconH:i.height,buttonW:a.width,buttonH:a.height,font:ls.fontSize,line:ls.lineHeight,gap:lr.top-i.bottom,text:l.innerText,clipped:l.scrollWidth>l.clientWidth+1||lr.height>parseFloat(ls.lineHeight)+1,color:getComputedStyle(b).color}})}})()`);
    const near = (a,b,label) => assert.ok(Math.abs(a-b)<=1, `${label} ${a} vs ${b}`);
    const verifyMeasure = (value, width, names) => {
      assert.equal(value.buttons.length,4); assert.equal(value.overflow,false);
      near(value.height,73+value.padding,"nav height"); near(value.bottom,844,"bottom edge");
      value.buttons.forEach((b,i)=>{near(b.x,(i+0.5)*width/4,"icon center");near(b.buttonW,width/4,"touch column");near(b.iconW,24,"icon width");near(b.iconH,24,"icon height");near(b.buttonH,72,"touch height");assert.equal(b.font,"11px");assert.equal(b.text,names[i]);assert.equal(b.clipped,false);});
    };
    const compare = (a,b) => {
      for(const field of ["height","bottom","left","width","padding"]) near(a[field],b[field],field);
      assert.equal(a.border,b.border); assert.equal(a.background,b.background);
      a.buttons.forEach((button,i)=>{for(const field of ["x","y","iconW","iconH","buttonW","buttonH","gap"]) near(button[field],b.buttons[i][field],field);assert.equal(button.font,b.buttons[i].font);assert.equal(button.line,b.buttons[i].line);});
      assert.equal(a.buttons[1].color,b.buttons[1].color); assert.equal(a.buttons[2].color,b.buttons[2].color);
    };
    const measurements = new Map();
    const noPortal = `!document.querySelector('[role="dialog"] [data-webtoon-brand-header]') && !document.querySelector('main.fixed h1')`;
    const returnedCart = `location.pathname==='/qrorder/order' && !${nav}.inert && ${cart}.querySelector('button[aria-expanded="true"]') && ${noPortal} && !history.state?.tdkQrCartWebtoon`;
    const pendingCount = async () => Number((await db.execute("SELECT COUNT(*) n FROM qr_orders o JOIN qr_sessions s ON s.qr_session_id=o.qr_session_id WHERE s.table_id=?",[tableId]))[0][0].n);
    const readCart = () => evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)})||'[]')`);
    const cartSnapshot = () => evaluate(`({rows:[...${cart}.querySelectorAll('[aria-label$=" 수량 +"]')].map(b=>b.closest('div.grid').innerText),payment:${cart}.querySelector('[data-qr-payment-summary]')?.innerText,scroll:${cart}.querySelector('.overflow-y-auto').scrollTop})`);
    let safeAreaSupported = false;
    try {
      await navigate("/qrorder");
      await wait(`${nav}?.children.length===4 && !!${nav}.querySelector('a[href="/qrorder/order"]') && !!document.querySelector('[data-qr-top-notice]')`,"authenticated history bottom menu and data");
      await checkTitleCenter("history","HISTORY WITH MIXED TOP NOTICE");
      for (const width of widths) {
        await setViewport({width,height:844,deviceScaleFactor:1,mobile:true});
        for (const [locale,label,fan,,comic,language,order] of locales) {
          await chooseLanguage(locale,label); const measured = await measure();
          verifyMeasure(measured,width,[fan,comic,language,order]); measurements.set(`${width}:${locale}`,measured);
          if(width===390&&locale==="ko") { await sleep(250); await capture(".codex-backups/qr-bottom-nav-history-390.png"); }
        }
      }
      await chooseLanguage("ko","한국어");
      await setViewport({width:390,height:844,deviceScaleFactor:1,mobile:true});
      try {
        await send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 24 } });
        await sleep(200);
        assert.equal(await evaluate(`parseFloat(getComputedStyle(${nav}).paddingBottom)`),24);
        measurements.set("safeArea",await measure()); safeAreaSupported=true;
      } catch { console.log("SKIP nonzero safe-area override: Chrome does not expose it"); }
      finally { await send("Emulation.setSafeAreaInsetsOverride",{insets:{bottom:0}}).catch(()=>undefined); }
      await evaluate(`${nav}.querySelector('a[href="/qrorder/order"]').click()`);
      await wait(`location.pathname==='/qrorder/order' && !!document.querySelector('[data-qr-menu-page]') && ${nav}?.inert`,"authenticated order and hidden nav");
      if(verifyInitialPosition) {
        const noticeImage=`document.querySelector('img[src*="${imageId}"]')`;
        await wait(`(${noticeImage})?.naturalWidth>0 && document.body.textContent.includes(${JSON.stringify(orderNoticeBody.trim())})`,"actual long order notice and image fully rendered");
        await checkTitleCenter("order","ORDER WITH LONG NOTICE AND IMAGE ON");
        const listing=await call("/api/admin/qr-content?screen=order&position=top",{cookie});expect(listing,200,"order notice fixture listing");
        const item=listing.data.items.find(value=>value.id===orderNoticeId);assert.ok(item);
        const off=await call(`/api/admin/qr-content/${orderNoticeId}`,{method:"PATCH",cookie,body:{revision:item.revision,isActive:false}});expect(off,200,"order notice fixture OFF");
        try {
          await navigate("/qrorder/order");await wait(`!!document.querySelector('[data-qr-menu-page]')`,"order without fixture notice");await sleep(350);
          assert.equal(await evaluate(`!!${noticeImage}`),false);await checkTitleCenter("order","ORDER WITH NOTICE OFF");
        }finally{
          expect(await call(`/api/admin/qr-content/${orderNoticeId}`,{method:"PATCH",cookie,body:{revision:off.data.item.revision,isActive:true}}),200,"restore fixture order notice ON");
        }
        await navigate("/qrorder/order");await wait(`(${noticeImage})?.naturalWidth>0 && !!document.querySelector('[data-qr-menu-page]')`,"order notice restored");await checkTitleCenter("order","ORDER NOTICE ON RESTORED");
      }
      await wait(`${nav}.getBoundingClientRect().top>=innerHeight-1`,"order page nav remains offscreen");
      await capture(".codex-backups/qr-bottom-nav-order-390.png");
      await openCart();
      assert.ok(await evaluate(`${orderMenu}.disabled`),"empty cart send disabled");
      for (const width of widths) {
        await setViewport({width,height:844,deviceScaleFactor:1,mobile:true});
        for (const [locale,label,,home,comic,language,,sendLabel] of locales) {
          await chooseLanguage(locale,label); const measured=await measure();
          verifyMeasure(measured,width,[home,comic,language,sendLabel]); compare(measurements.get(`${width}:${locale}`),measured);
          if(locale==="ko") console.log(`MENU GEOMETRY ${width}px`,JSON.stringify({historyCenters:measurements.get(`${width}:ko`).buttons.map(b=>b.x),cartCenters:measured.buttons.map(b=>b.x),height:measured.height,icon:measured.buttons[0].iconW,font:measured.buttons[0].font}));
        }
      }
      await chooseLanguage("ko","한국어"); await setViewport({width:390,height:844,deviceScaleFactor:1,mobile:true});
      if(safeAreaSupported){ await send("Emulation.setSafeAreaInsetsOverride",{insets:{bottom:24}});await wait(`parseFloat(getComputedStyle(${nav}).paddingBottom)===24`,"cart safe area");compare(measurements.get("safeArea"),await measure());await send("Emulation.setSafeAreaInsetsOverride",{insets:{bottom:0}});console.log("PASS actual 24px safe area comparison"); }
      await evaluate(`${nav}.children[0].click()`);
      await wait(`location.pathname==='/qrorder' && !!${nav}?.querySelector('a[href="/qrorder/order"]')`,"existing cart home action and authenticated order link");
      await evaluate(`${nav}.querySelector('a[href="/qrorder/order"]').click()`);
      await wait(`location.pathname==='/qrorder/order' && !!document.querySelector('[data-qr-menu-page]')`,"existing order action");
      console.log("PASS actual 360/390/430, five languages, four column geometry, empty cart, history fan and collapsed order policy");

      const add = name=>`[...document.querySelectorAll('[data-qr-menu-page] article button[aria-label]')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(`${name} 장바구니에 담기`)})`;
      const addOne = async name => { await wait(`(${add(name)})?.disabled===false`,"menu quick add ready"); await evaluate(`(${add(name)}).click()`); await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)})||'[]').length>0`,"item added"); };
      await addOne(promoMenu.name); await openCart();
      await evaluate(`${cart}.querySelector('button[aria-label=${JSON.stringify(`${promoMenu.name} 삭제`)}]').click()`);
      await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)})||'[]').length===0 && ${orderMenu}.disabled`,"line removal works");
      await closeCart(); await addOne(optionMenu.name); await openCart();
      await evaluate(`${cart}.querySelector('button[aria-label="장바구니 비우기"]').click()`);
      await wait(`!!document.querySelector('[aria-labelledby="qr-clear-cart-title"]')`,"clear cart confirmation");
      await evaluate(`document.querySelector('[aria-labelledby="qr-clear-cart-title"] button.bg-blue-700').click()`);
      await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)})||'[]').length===0 && ${orderMenu}.disabled`,"clear all works");
      await closeCart(); console.log("PASS individual deletion and clear-all confirmation");
      for (const [menu,qty] of [[promoMenu,Number(promotion.buy_quantity)+Number(promotion.reward_quantity)],[optionMenu,1]]) {
        await wait(`(${add(menu.name)})?.disabled===false`,"menu ready");
        for(let i=0;i<qty;i++){await evaluate(`(${add(menu.name)}).click()`); await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)})||'[]').some(l=>l.menuId===${menu.menuId}&&l.qty===${i+1})`,"actual cart quantity saved");}
      }
      await openCart();
      await wait(`!!${cart}.querySelector('[data-qr-promotion-line="true"]') && !!${cart}.querySelector('[data-qr-payment-summary] .line-through')`,"discount and total");
      const initialCart = await readCart();
      const optionLine = initialCart.find(l=>l.menuId===optionMenu.menuId); assert.ok(optionLine.options.length>0,"real configured option saved");
      assert.equal(initialCart.find(l=>l.menuId===promoMenu.menuId).qty,Number(promotion.buy_quantity)+Number(promotion.reward_quantity));
      const preview=await call("/api/qr/promotion-preview",{cookie:qrCookie,method:"POST",body:{mode:"table",cart:initialCart}});expect(preview,200,"actual promotion preview");assert.ok(Number(preview.data.discount)>0);
      const checkPaymentLayout = async()=>assert.ok(await evaluate(`(()=>{const p=${cart}.querySelector('[data-qr-payment-summary]').getBoundingClientRect(),n=${nav}.getBoundingClientRect();return p.left>=0&&p.right<=innerWidth+1&&p.bottom<=n.top+1})()`),"payment summary above nav without overlap");
      for (const width of widths) {
        await setViewport({width,height:844,deviceScaleFactor:1,mobile:true});
        await checkPaymentLayout(); const measured=await measure();
        verifyMeasure(measured,width,["홈","TDK 웹툰","언어선택","주문전송"]); compare(measurements.get(`${width}:ko`),measured);
      }
      await setViewport({width:390,height:844,deviceScaleFactor:1,mobile:true});
      await wait(`!document.body.innerText.includes(${JSON.stringify(`${optionMenu.name} 장바구니에 담았습니다`)})`,"quick add feedback cleared");
      await capture(".codex-backups/qr-bottom-nav-cart-390.png");
      await evaluate(`${orderMenu}.click()`);
      await wait(`!!document.querySelector('#qr-visitor-dialog-title')`,"visitor dialog before sending");
      await evaluate(`document.querySelector('[data-visitor-value="adult"]').nextElementSibling.click();document.querySelector('[data-visitor-value="child"]').nextElementSibling.click()`);
      const people=await evaluate(`[...document.querySelectorAll('[data-visitor-value]')].map(e=>Number(e.textContent))`);
      await evaluate(`document.querySelector('[aria-labelledby="qr-visitor-dialog-title"] button.bg-white').click()`);
      await wait(`!document.querySelector('#qr-visitor-dialog-title') && !${nav}.inert`,"cancel visitor confirmation retains cart");
      const savedSnapshot=await cartSnapshot();
      assert.equal(await pendingCount(),0);
      const authBefore=await call('/api/qr/order-auth',{cookie:qrCookie}); expect(authBefore,200,"same QR context before webtoon");
      const sessionCookie=async()=> (await send("Network.getCookies",{urls:[new URL('/qrorder/order',base).href]})).cookies.find(c=>c.name==='tdkon_qr_session')?.value;
      const sessionBefore=await sessionCookie();assert.ok(sessionBefore);

      const openComics=async()=>{
        const point=await evaluate(`(()=>{const r=${nav}.children[1].getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);
        await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
        await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await wait(`!!document.querySelector('[role="dialog"] [data-webtoon-brand-header]') && history.state?.tdkQrCartWebtoon===true`,"cart webtoon list");
      };
      if(verifyInitialPosition) {
        await evaluate("window.scrollTo(0,900)");await wait("window.scrollY>=800","scrolled order underneath cart before webtoon");
      }
      await openComics();
      const card=`document.querySelector('[role="dialog"] button[aria-label=${JSON.stringify(tag)}]')`;
      await wait(`!!${card}`,"fixture comic card");await evaluate(`${card}.scrollIntoView({block:'center',behavior:'instant'})`);await wait(`${card}?.querySelector('img')?.naturalWidth>0`,"comic thumbnail");await evaluate(`${card}.click()`);
      await wait(`document.querySelector('main.fixed h1')?.textContent===${JSON.stringify(tag)} && [...document.querySelectorAll('main.fixed img[src*="${webtoonAsset}"]')].filter(e=>e.naturalWidth>0).length===3`,"actual comic reader scenes");
      await evaluate(`document.querySelector('main.fixed button[aria-label="메뉴 펼치기"]').click()`);
      await wait(`!!document.querySelector('main.fixed nav button[aria-label="홈"]') && !document.querySelector('main.fixed nav').parentElement.inert`,"reader menu expanded");
      await evaluate(`document.querySelector('main.fixed nav button[aria-label="홈"]').click()`);await wait(returnedCart,"reader home returns to original cart");
      await checkTitleCenter("order","READER TO CART CENTER");
      assert.deepEqual(await readCart(),initialCart);assert.deepEqual(await cartSnapshot(),savedSnapshot);assert.equal(await pendingCount(),0);
      await openComics();
      await chooseLanguage("en","English",`document.querySelector('[role="dialog"] nav').children[2]`);
      await evaluate(`document.querySelector('[role="dialog"] nav').children[0].click()`);await wait(returnedCart,"list home returns to cart in selected language");assert.equal(await evaluate('document.documentElement.lang'),"en");assert.deepEqual(await readCart(),initialCart);await chooseLanguage("ko","한국어");await wait(`${cart}.querySelector('[data-qr-payment-summary]').innerText===${JSON.stringify(savedSnapshot.payment)}`,"same discount and payment after language return");
      await openComics();await evaluate("history.back()");await wait(returnedCart,"browser back returns to original cart");
      await checkTitleCenter("order","BROWSER BACK TO CART CENTER");
      await evaluate("history.forward()");await wait(`!!document.querySelector('[role="dialog"] [data-webtoon-brand-header]')`,"browser forward restores webtoon");
      await evaluate(`document.querySelector('[role="dialog"] nav').children[3].click()`);await wait(returnedCart,"webtoon order action returns to cart");
      await checkTitleCenter("order","WEBTOON ORDER TO CART CENTER");
      assert.deepEqual(await readCart(),initialCart);assert.equal(await sessionCookie(),sessionBefore);assert.equal(await pendingCount(),0);
      const authAfter=await call('/api/qr/order-auth',{cookie:qrCookie});expect(authAfter,200,"same QR context after webtoon");
      for(const key of ['tableId','qrSessionId','visitKey','representativeState']) assert.equal(authAfter.data[key],authBefore.data[key]);
      await checkPaymentLayout();
      const plus=`${cart}.querySelector('button[aria-label=${JSON.stringify(`${promoMenu.name} 수량 +`)}]')`;
      const minus=`${cart}.querySelector('button[aria-label=${JSON.stringify(`${promoMenu.name} 수량 -`)}]')`;
      const originalQty=initialCart.find(l=>l.menuId===promoMenu.menuId).qty;
      const savedQty=`JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)})).find(l=>l.menuId===${promoMenu.menuId})?.qty`;
      await evaluate(`${plus}.click()`);await wait(`${savedQty}===${originalQty+1}`,"quantity increment after return");
      await evaluate(`${minus}.click()`);await wait(`${savedQty}===${originalQty}`,"quantity restored");
      assert.deepEqual(await readCart(),initialCart);
      const handle=await evaluate(`(()=>{const r=${cart}.querySelector('button[aria-expanded="true"]').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[handle]});
      await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:handle.x,y:handle.y+85}]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await wait(`${nav}.inert && ${nav}.getBoundingClientRect().top>=innerHeight-1`,"cart touch-drag close");
      await sleep(400); await openCart();assert.deepEqual(await readCart(),initialCart);
      await evaluate(`${orderMenu}.click()`);await wait(`!!document.querySelector('#qr-visitor-dialog-title')`,"visitor dialog after webtoon");assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-visitor-value]')].map(e=>Number(e.textContent))`),people);assert.equal(await pendingCount(),0);
      console.log("PASS actual cart items, quantities, options, visitors, discount, total, locale, browser back/forward and QR session preserved; no automatic order");
      if(policy.data.authEnabled){const [[state]]=await db.query("SELECT * FROM tv_qr_auth_code_state WHERE state_id=1");assert.ok(state?.issuance_id===null&&state.code===null,"TEST TV idle");onTvState(state);}
      await evaluate(`document.querySelector('[aria-labelledby="qr-visitor-dialog-title"] button.bg-blue-600').click()`);
      if(policy.data.authEnabled){
        const keypad=`[...document.querySelectorAll('[aria-label="인증번호 숫자 키패드"] button:not(:disabled)')]`;
        await wait(`!!document.querySelector('#qr-order-auth-title')&&${keypad}.length>=10`,"TEST TV auth keypad");
        const [[owned]]=await db.execute("SELECT s.issuance_id FROM tv_qr_auth_code_state s JOIN qr_order_auth_attempts a ON a.issuance_id=s.issuance_id WHERE s.state_id=1 AND a.table_id=?",[tableId]);assert.ok(owned);
        const tv=await call('/api/tdktv/qr-auth-code');expect(tv,200,"actual TV code");assert.ok(tv.data.issuanceId===owned.issuance_id&&/^\d{2}$/.test(tv.data.code??""));for(const digit of tv.data.code)await evaluate(`${keypad}.find(b=>b.textContent.trim()===${JSON.stringify(digit)}).click()`);
      }
      await wait(`location.pathname==='/qrorder'&&!!document.querySelector('[data-qr-history-backdrop]')`,"actual send returns to history");
      assert.equal(await pendingCount(),1);
      const [[submitted]]=await db.execute("SELECT o.qr_order_id,o.visitor_adult_count,o.visitor_child_count,o.subtotal_amount FROM qr_orders o JOIN qr_sessions s ON s.qr_session_id=o.qr_session_id WHERE s.table_id=? AND o.status='PENDING'",[tableId]);assert.ok(submitted);assert.deepEqual([submitted.visitor_adult_count,submitted.visitor_child_count],people);assert.equal(Number(submitted.subtotal_amount),Number(preview.data.subtotal));
      const [lines]=await db.execute("SELECT menu_id,qty FROM qr_order_items WHERE qr_order_id=? ORDER BY menu_id",[submitted.qr_order_id]);assert.deepEqual(lines.map(l=>({menuId:Number(l.menu_id),qty:Number(l.qty)})),initialCart.map(l=>({menuId:l.menuId,qty:l.qty})).sort((a,b)=>a.menuId-b.menuId));
      const [options]=await db.execute("SELECT i.menu_id,o.modifier_option_id,o.qty FROM qr_order_item_options o JOIN qr_order_items i ON i.qr_order_item_id=o.qr_order_item_id WHERE i.qr_order_id=? ORDER BY i.menu_id,o.modifier_option_id",[submitted.qr_order_id]);
      assert.deepEqual(options.map(o=>({menuId:Number(o.menu_id),modifierOptionId:Number(o.modifier_option_id),qty:Number(o.qty)})),initialCart.flatMap(l=>l.options.map(o=>({menuId:l.menuId,...o}))).sort((a,b)=>a.menuId-b.menuId||a.modifierOptionId-b.modifierOptionId));
      await wait(`document.body.innerText.includes(${JSON.stringify(promoMenu.name)})`,"pending order displayed");
      await checkTitleCenter("history","HISTORY AFTER REAL ORDER SUBMISSION");
      console.log("PASS explicit real TEST order sent once with original quantities and visitor values");
    } finally {
      const cookies=await send("Network.getCookies",{urls:[new URL('/api/qr/cart-events',base).href]}).catch(()=>null);
      const visitor=cookies?.cookies.find(c=>c.name==='tdkon_qr_visit');if(visitor)onVisitorHash(createHash('sha256').update(decodeURIComponent(visitor.value)).digest('hex'));
    }
  });
  return [];
}
