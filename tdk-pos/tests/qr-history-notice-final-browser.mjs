import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

// Runs against an already verified TDK_POS_TEST service using an actual scan session
// and temporary records owned by qr-notice-final2-http.integration.mjs.
export async function verifyFinalNoticeBrowser({ base, cookie, qrCookie, scanEntryPath, tag, item, legacyItem, topWebtoon, webtoonId, webtoonAsset, imageId, first, db, tableId, call, expect, onTvState }) {
  const failures = [];
  const locales = [["ko", "한국어"], ["en", "English"], ["ja", "日本語"], ["zh-CN", "简体中文"], ["zh-TW", "繁體中文"]];
  const customerTop = async locale => {
    const result = await call(`/api/qr/content?screen=order_history&position=top&locale=${locale}`, { cookie: qrCookie });
    expect(result, 200, "customer top content");
    return result.data.items;
  };
  const koreanTop = await customerTop("ko");
  const heading = id => `document.querySelector('[data-qr-top-notice="${id}"] > button')`;
  const body = id => `document.querySelector('[data-qr-top-notice="${id}"] [data-qr-notice-body]')`;
  const expanded = id => `${heading(id)}?.getAttribute('aria-expanded')==='true'`;
  const captionVisible = (scope, value) => {
    const selector = `[aria-label=${JSON.stringify(value)}]`;
    return `(()=>{const c=(${scope})?.querySelector(${JSON.stringify(selector)});return !!c&&c.querySelectorAll('span').length>0&&c.textContent.replace(/\\s/g,'')===${JSON.stringify(value.replace(/\s/g, ""))}&&[...c.querySelectorAll('span')].every(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0)})()`;
  };
  const allCollapsed = `document.querySelectorAll('[data-qr-top-notice]').length===${koreanTop.length} && [...document.querySelectorAll('[data-qr-top-notice] > button')].every(b=>b.getAttribute('aria-expanded')==='false') && [...document.querySelectorAll('[data-qr-notice-body]')].every(e=>e.hidden && !e.hasChildNodes() && e.getBoundingClientRect().height===0)`;
  const noOverflow = `document.documentElement.scrollWidth<=innerWidth+1 && [...document.querySelectorAll('[data-qr-top-notice]')].every(e=>e.getBoundingClientRect().left>=-1 && e.getBoundingClientRect().right<=innerWidth+1)`;
  const center = backdrop => `(()=>{const h=document.querySelector('[data-qr-fixed-hero]')?.getBoundingClientRect(),t=document.querySelector('[data-qr-menu-background-anchor="title"]')?.getBoundingClientRect(),b=document.querySelector(${JSON.stringify(backdrop)})?.getBoundingClientRect();return h&&t&&b&&Math.abs((h.top+h.bottom-t.top-t.bottom)/2)<=1&&Math.abs((t.top+t.bottom)/2-b.top)<=1})()`;
  let readState;
  const phase = async (description, verify) => {
    try { await verify(); console.log(`PASS authenticated TEST ${description}`); }
    catch (error) {
      const state = await readState?.().catch(() => null);
      failures.push(`${description}: ${error.message}`);
      console.log(`FAIL authenticated TEST ${description}: ${error.message} ${JSON.stringify(state)}`);
    }
  };

  await withPromotionChrome({ base, cookie: `${cookie}; ${qrCookie}`, viewport: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, commandTimeoutMs: 55000 }, async ({ navigate, wait, evaluate, setViewport, send, screenshot }) => {
    readState = () => evaluate(`({path:location.pathname,locale:document.documentElement.lang,ready:document.readyState,notices:document.querySelectorAll('[data-qr-top-notice]').length,expanded:document.querySelectorAll('[data-qr-top-notice]>button[aria-expanded="true"]').length,scrollY,width:innerWidth,scrollWidth:document.documentElement.scrollWidth,reader:!!document.querySelector('main button[aria-label="메뉴 펼치기"]'),cart:!!document.querySelector('[data-qr-cart-sheet]')})`);
    const chooseLanguage = async (locale, label, control = "[data-qr-bottom-nav] > button:nth-child(3)") => {
      await evaluate(`document.querySelector(${JSON.stringify(control)}).click()`);
      await wait(`!!document.querySelector('[aria-labelledby="qr-language-title"]')`, "language dialog");
      await evaluate(`([...document.querySelectorAll('[aria-labelledby="qr-language-title"] button')].find(b=>b.firstElementChild?.textContent===${JSON.stringify(label)})).click()`);
      await wait(`document.documentElement.lang===${JSON.stringify(locale)}`, `language ${locale}`);
    };
    const toggle = async id => {
      await evaluate(`${heading(id)}.scrollIntoView({block:'center',behavior:'instant'})`);
      await wait(`(()=>{const b=${heading(id)},r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.left+12,r.top+r.height/2))})()`, `uncovered touch target ${id}`);
      const point = await evaluate(`(()=>{const r=${heading(id)}.getBoundingClientRect();return {x:r.left+12,y:r.top+r.height/2}})()`);
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const openHome = async () => { await navigate("/qrorder"); await wait(allCollapsed, "collapsed home"); };
    const layout = id => `(()=>{const b=${heading(id)},r=b.getBoundingClientRect(),icons=[...b.querySelectorAll('svg')].map(e=>e.getBoundingClientRect());return r.height>=44&&icons.length===2&&Math.abs(icons[0].top+icons[0].height/2-icons[1].top-icons[1].height/2)<=1&&icons[0].left>=r.left&&icons[1].right<=r.right})()`;

    await phase("fresh QR scan, registered order, mobile touch, legacy title and zero collapsed height", async () => {
      // Use the normal session cookie issued by the verified scan, and keep the
      // browser on TEST even if the service advertises a different redirect origin.
      await navigate(scanEntryPath);
      await wait(`location.pathname==='/qrorder/order' || location.pathname==='/qrorder'`, "fresh scan customer entry");
      // An empty visit enters the order screen according to the existing QR entry policy.
      if (await evaluate(`location.pathname==='/qrorder/order'`)) {
        await wait(`!!document.querySelector('[data-qr-bottom-nav] > button:first-child') && document.body.innerText.includes(${JSON.stringify(first.text)})`, "hydrated order screen home control");
        await evaluate(`document.querySelector('[data-qr-bottom-nav] > button:first-child').click()`);
      }
      await wait(`location.pathname==='/qrorder' && ${allCollapsed}`, "fresh scan to history");
      await wait(`document.querySelector('[data-qr-menu-background-anchor="title"]')?.innerText.includes(${JSON.stringify(tag)})`, "temporary table number displayed");
      assert.equal(await evaluate(`!!document.querySelector('section[aria-label="AI 도우미"]')`), false, "current TEST runtime is unavailable");
      for (const width of [360, 390, 430]) {
        await setViewport({ width, height: 844, deviceScaleFactor: 1, mobile: true });
        await openHome();
        await wait(center("[data-qr-history-backdrop]"), `history title center ${width}`);
        assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-qr-top-notice]')].map(e=>e.dataset.qrTopNotice)`), koreanTop.map(value => value.id));
        assert.equal(await evaluate(`${heading(item.id)}.innerText`), tag);
        const legacy = koreanTop.find(value => value.id === legacyItem.id).text;
        const title = `${Array.from(legacy.split(/\r?\n/).find(line => line.trim()).trim()).slice(0, 100).join("")}…`;
        assert.equal(await evaluate(`${heading(legacyItem.id)}.innerText`), title);
        assert.ok(await evaluate(`${heading(legacyItem.id)}.getBoundingClientRect().height>44 && ${layout(legacyItem.id)} && ${layout(item.id)} && ${noOverflow}`));
        await evaluate(`${heading(item.id)}.scrollIntoView({block:'center',behavior:'instant'})`);
        await sleep(100);
        if (width === 390) await screenshot(".codex-backups/qr-history-final-authenticated-collapsed.png");
        const before = await evaluate(`({scroll:scrollY,nextTop:${heading(legacyItem.id)}.getBoundingClientRect().top+scrollY,titleTop:document.querySelector('[data-qr-menu-background-anchor="title"]').getBoundingClientRect().top+scrollY})`);
        await toggle(item.id);
        await wait(`${expanded(item.id)} && ${body(item.id)}.querySelector('img[src*="${imageId}"]')?.naturalWidth>0`, "mixed notice image loaded");
        assert.ok(await evaluate(`Math.abs(scrollY-${before.scroll})<=2 && ${noOverflow} && ${body(item.id)}.getBoundingClientRect().height>0`), "expansion should preserve scroll and fit width");
        assert.ok(await evaluate(`Math.abs(${heading(legacyItem.id)}.getBoundingClientRect().top+scrollY-${before.nextTop}-${body(item.id)}.getBoundingClientRect().height)<=2 && Math.abs(document.querySelector('[data-qr-menu-background-anchor="title"]').getBoundingClientRect().top+scrollY-${before.titleTop})<=2`), "content below moves naturally and title document position stays fixed");
        assert.equal(await evaluate(`${heading(item.id)}.lastElementChild.querySelector('path').getAttribute('d')`), "m6 15 6-6 6 6");
        assert.ok(await evaluate(`${body(item.id)}.innerText.includes(${JSON.stringify(first.text)})`));
        assert.ok(await evaluate(`(()=>{const r=${body(item.id)}.querySelector('img').getBoundingClientRect();return r.left>=-1 && r.right<=innerWidth+1})()`));
        if (width === 390) await screenshot(".codex-backups/qr-history-final-authenticated-expanded.png");
        await toggle(legacyItem.id); await wait(expanded(legacyItem.id), "legacy expands independently");
        assert.ok(await evaluate(`${expanded(item.id)} && ${body(legacyItem.id)}.innerText.includes('한국어 원문 전체') && ${noOverflow}`));
        await toggle(item.id); await wait(`${body(item.id)}.hidden && !${body(item.id)}.hasChildNodes()`, "mixed collapsed");
        assert.ok(await evaluate(expanded(legacyItem.id)));
        await toggle(legacyItem.id); await wait(allCollapsed, "all collapsed again");
        const bottomCard = `document.querySelector('[data-qr-history-bottom-content] button[aria-label=${JSON.stringify(tag)}]')`;
        await wait(`!!${bottomCard}`, "bottom comic card exists");
        await evaluate(`${bottomCard}.scrollIntoView({block:'center',behavior:'instant'})`);
        await wait(`${bottomCard}?.querySelector('img')?.naturalWidth>0`, "bottom comic image loaded");
        assert.ok(await evaluate(`Math.abs(document.querySelector('[data-qr-menu-background-anchor="title"]').getBoundingClientRect().top)<=1`), "history title remains sticky through bottom comic while all notices are collapsed");
      }
    });

    await phase("five languages, Korean legacy fallback and actual ADMIN OFF/ON", async () => {
      await openHome(); await toggle(item.id); await wait(expanded(item.id), "notice expanded");
      await toggle(legacyItem.id); await wait(expanded(legacyItem.id), "legacy expanded");
      for (const [locale, label] of locales) {
        if (locale !== "ko") await chooseLanguage(locale, label);
        const available = await customerTop(locale);
        const notice = available.find(value => value.id === item.id);
        const legacy = available.find(value => value.id === legacyItem.id);
        const firstLine = legacy.text.split(/\r?\n/).find(line => line.trim()).trim();
        const chars = Array.from(firstLine);
        const title = chars.length > 100 ? `${chars.slice(0, 100).join("")}…` : firstLine;
        await wait(`${heading(item.id)}?.innerText===${JSON.stringify(notice.title)} && ${body(item.id)}?.textContent.includes(${JSON.stringify(notice.blocks[2].text)}) && ${heading(legacyItem.id)}?.innerText===${JSON.stringify(title)}`, `localized notice and legacy ${locale}`);
        assert.ok(await evaluate(`${expanded(item.id)} && ${expanded(legacyItem.id)} && ${layout(legacyItem.id)} && ${noOverflow}`));
        if (locale === "zh-TW") assert.equal(legacy.text, koreanTop.find(value => value.id === legacyItem.id).text);
      }
      await chooseLanguage("ko", "한국어");
      const setActive = async active => {
        const list = await call("/api/admin/qr-content?screen=order_history&position=top", { cookie });
        const current = list.data.items.find(value => value.id === item.id);
        expect(await call(`/api/admin/qr-content/${item.id}`, { method: "PATCH", cookie, body: { revision: current.revision, isActive: active } }), 200, `fixture ${active ? "ON" : "OFF"}`);
        await evaluate("window.dispatchEvent(new Event('focus'))");
      };
      try {
        await setActive(false); await wait(`!${heading(item.id)}`, "OFF removes title and body");
        assert.ok(await evaluate(expanded(legacyItem.id)));
      } finally { await setActive(true); }
      await wait(`${heading(item.id)}?.getAttribute('aria-expanded')==='false'`, "ON restored collapsed");
      assert.ok(await evaluate(expanded(legacyItem.id)));
    });

    await phase("real polling, scroll stability, reload, browser tab return", async () => {
      await openHome(); await toggle(item.id); await wait(expanded(item.id), "expanded for refresh");
      await toggle(legacyItem.id); await wait(expanded(legacyItem.id), "second expanded for refresh");
      await evaluate("window.scrollBy({top:100,behavior:'instant'})");
      const before = await evaluate(`({y:scrollY,orders:performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/qr/table-orders')).length,notices:performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/qr/content?screen=order_history')).length})`);
      await sleep(48000);
      assert.ok(await evaluate(`${expanded(item.id)} && ${expanded(legacyItem.id)} && Math.abs(scrollY-${before.y})<=2`));
      assert.ok(await evaluate(`performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/qr/table-orders')).length>${before.orders} && performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/qr/content?screen=order_history')).length>${before.notices}`));
      await send("Page.reload"); await wait(allCollapsed, "reload reset");
      await toggle(item.id); await wait(expanded(item.id), "before tab switch");
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      try {
        await wait(`document.visibilityState==='hidden'`, "real background tab");
        await send("Page.bringToFront"); await wait(`document.visibilityState==='visible' && ${allCollapsed}`, "real tab foreground reset");
      } finally { await send("Target.closeTarget", { targetId }); }
      await toggle(item.id); await wait(expanded(item.id), "before blur and focus");
      await evaluate("window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'))");
      await wait(allCollapsed, "visible-document reactivation event reset");
    });

    await phase("inline webtoon scenes, list/detail, translated caption, scrolling and home return", async () => {
      await openHome(); await toggle(topWebtoon.id);
      const loaded = `${body(topWebtoon.id)}?.querySelectorAll('img[src*="${webtoonAsset}"]').length===3 && [...${body(topWebtoon.id)}.querySelectorAll('img')].every(e=>e.naturalWidth>0)`;
      await wait(loaded, "inline comic panels and thumbnail");
      await wait(captionVisible(body(topWebtoon.id), `${tag} 한국어 자막`), "inline Korean fitted caption painted");
      assert.ok(await evaluate(`${body(topWebtoon.id)}.textContent.includes(${JSON.stringify(`${tag} 말풍선`)})`), "inline Korean overlay visible");
      assert.ok(await evaluate(noOverflow), "inline comic fits the viewport");
      await chooseLanguage("en", "English");
      await wait(`${captionVisible(body(topWebtoon.id), `${tag} English caption`)} && ${body(topWebtoon.id)}?.textContent.includes(${JSON.stringify(`${tag} English bubble`)})`, "inline translated comic");
      await chooseLanguage("ko", "한국어");
      await wait(loaded, "inline comic Korean again");
      await evaluate("document.querySelector('[data-qr-bottom-nav] > button:nth-child(2)').click()");
      const card = `document.querySelector('[role="dialog"] button[aria-label=${JSON.stringify(tag)}]')`;
      await wait(`!!${card}`, "real webtoon list card exists");
      await evaluate(`${card}.scrollIntoView({block:'center',behavior:'instant'})`);
      await wait(`${card}?.querySelector('img')?.naturalWidth>0`, "real TDK webtoon list card");
      await evaluate(`${card}.click()`);
      const reader = `([...document.querySelectorAll('main.fixed')].find(e=>e.querySelector('h1')?.textContent===${JSON.stringify(tag)}))`;
      await wait(`${reader}?.querySelectorAll('img[src*="${webtoonAsset}"]').length===3 && ${captionVisible(reader, `${tag} 한국어 자막`)}`, "real reader details");
      await evaluate(`(${reader}).querySelector('.overflow-y-auto').scrollTop=500`);
      assert.ok(await evaluate(`(${reader}).querySelector('.overflow-y-auto').scrollTop>0`));
      await evaluate(`(${reader}).querySelector('button[aria-label="메뉴 펼치기"]').click()`);
      await wait(`!!(${reader})?.querySelector('nav button[aria-label="홈"]') && !(${reader})?.querySelector('nav').parentElement.inert`, "reader home control");
      await evaluate(`(${reader}).querySelector('nav button[aria-label="홈"]').click()`);
      await wait(allCollapsed, "webtoon home resets notices");
    });

    await phase("order screen notices, sticky menu, cart, home and actual pending order", async () => {
      await openHome(); await toggle(item.id); await wait(expanded(item.id), "before going to order");
      const orderPath = `document.querySelector('[data-qr-bottom-nav] a[href="/qrorder/order"]')`;
      await wait(`!!${orderPath}`, "order link available"); await evaluate(`${orderPath}.click()`);
      await wait(`location.pathname==='/qrorder/order' && !!document.querySelector('[data-qr-menu-page]') && document.body.innerText.includes(${JSON.stringify(first.text)})`, "order screen with original notice renderer");
      assert.equal(await evaluate(`document.querySelectorAll('[data-qr-top-notice]').length`), 0);
      assert.equal(await evaluate(`!!document.querySelector('section[aria-label="AI 도우미"]')`), false, "current TEST runtime is unavailable");
      await wait(center("[data-qr-menu-backdrop]"), "order title centered");
      await evaluate(`window.scrollTo({top:scrollY+document.querySelector('[data-qr-header]').getBoundingClientRect().top+100,behavior:'instant'})`);
      await wait(`Math.abs(document.querySelector('[data-qr-header]').getBoundingClientRect().top)<=1`, "category sticky after scroll");
      assert.ok(await evaluate(`!!document.querySelector('[data-qr-cart-sheet]') && document.documentElement.scrollWidth<=innerWidth+1`));
      await evaluate("document.querySelector('[data-qr-bottom-nav] > button:first-child').click()");
      await wait(`location.pathname==='/qrorder' && ${allCollapsed}`, "order home resets notices");
      await toggle(item.id); await wait(expanded(item.id), "before order submission");
      await evaluate(`${orderPath}.click()`);
      await wait(`location.pathname==='/qrorder/order' && !!document.querySelector('[data-qr-menu-page]')`, "order menu ready");
      const policy = await call('/api/qr/order-auth', { cookie: qrCookie }); expect(policy, 200, "actual order policy");
      if (!policy.data.availability?.allowed || policy.data.authUnavailable) throw new Error(`TEST order unavailable (${policy.data.availability?.reason ?? "auth unavailable"})`);
      const catalog = await call('/api/qr/menu-catalog', { cookie: qrCookie }); expect(catalog, 200, "actual menu catalog");
      const menu = catalog.data.menus.find(value => !value.isAdultOnly && !catalog.data.modifierGroups.some(group => group.menuId === value.menuId));
      assert.ok(menu, "TEST menu without modifiers required");
      const add = `[...document.querySelectorAll('[data-qr-menu-page] article button[aria-label]')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(`${menu.name} 장바구니에 담기`)})`;
      await wait(`(${add})?.disabled===false`, "menu add button"); await evaluate(`(${add}).click()`);
      await evaluate("document.querySelector('[data-qr-cart-sheet] button[aria-expanded=\"false\"]')?.click()");
      await wait(`document.querySelector('[data-qr-bottom-nav] > button:last-child')?.disabled===false`, "send enabled");
      if (policy.data.authEnabled) {
        const [[state]] = await db.query("SELECT * FROM tv_qr_auth_code_state WHERE state_id=1");
        assert.ok(state?.issuance_id === null && state.code === null, "TEST TV must be idle before requesting code"); onTvState(state);
      }
      await evaluate("document.querySelector('[data-qr-bottom-nav] > button:last-child').click()");
      await wait(`!!document.querySelector('#qr-visitor-dialog-title, #qr-order-auth-title') || location.pathname==='/qrorder'`, "visitor or auth prompt");
      if (await evaluate(`!!document.querySelector('#qr-visitor-dialog-title')`)) await evaluate(`document.querySelector('[aria-labelledby="qr-visitor-dialog-title"] button.bg-blue-600').click()`);
      if (policy.data.authEnabled) {
        const keypad = `[...document.querySelectorAll('[aria-label="인증번호 숫자 키패드"] button:not(:disabled)')]`;
        await wait(`!!document.querySelector('#qr-order-auth-title') && ${keypad}.length>=10`, "TEST TV keypad");
        const [[owned]] = await db.execute("SELECT s.issuance_id FROM tv_qr_auth_code_state s JOIN qr_order_auth_attempts a ON a.issuance_id=s.issuance_id WHERE s.state_id=1 AND a.table_id=?", [tableId]);
        assert.ok(owned, "TV code belongs to temporary TEST table");
        const tv = await call('/api/tdktv/qr-auth-code'); expect(tv, 200, "TV display code");
        assert.ok(tv.data.issuanceId === owned.issuance_id && /^\d{2}$/.test(tv.data.code ?? ""));
        for (const digit of tv.data.code) await evaluate(`${keypad}.find(b=>b.textContent.trim()===${JSON.stringify(digit)}).click()`);
      }
      await wait(`location.pathname==='/qrorder' && ${allCollapsed}`, "actual submitted order moves back collapsed");
      const [[order]] = await db.execute("SELECT COUNT(*) AS count FROM qr_orders o JOIN qr_sessions s ON s.qr_session_id=o.qr_session_id WHERE s.table_id=? AND o.status='PENDING'", [tableId]);
      assert.equal(Number(order.count), 1);
      await wait(`document.body.innerText.includes(${JSON.stringify(menu.name)})`, "submitted order displayed");
    });

    await phase("authenticated ADM webtoon preview", async () => {
      await setViewport({ width: 1280, height: 850, deviceScaleFactor: 1, mobile: false });
      await navigate(`/tdkadm/webtoons/${webtoonId}`);
      await wait(`document.querySelector('#webtoon-edit-title')?.value===${JSON.stringify(tag)}`, "real ADM comic editor");
      const previewButton = `([...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='미리보기'))`;
      await wait(`!!${previewButton} && Object.keys(${previewButton}).some(k=>k.startsWith('__reactProps'))`, "hydrated ADM preview control");
      await evaluate(`${previewButton}.click()`);
      const preview = `([...document.querySelectorAll('main.fixed')].find(e=>e.querySelector('h1')?.textContent===${JSON.stringify(tag)}))`;
      await wait(`!!${preview}`, "ADM reader preview opens");
      await wait(`${preview}?.querySelectorAll('img[src*="${webtoonAsset}"]').length===3 && [...${preview}.querySelectorAll('img[src*="${webtoonAsset}"]')].every(e=>e.naturalWidth>0)`, "ADM preview images loaded");
      await wait(captionVisible(preview, `${tag} 한국어 자막`), "ADM preview fitted caption");
      await screenshot(".codex-backups/qr-history-final-adm-webtoon-preview.png");
      await evaluate(`([...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='닫기')).click()`);
      await wait(`!${preview}`, "preview closed");
    });
  });
  return failures;
}
