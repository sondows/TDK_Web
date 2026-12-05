import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

// Render the real client and shipped CSS with in-memory API data. No DB access.
export async function verifyBoxPalettes() {
  const rowBefore = process.argv.includes("--row-before");
  const entry = `
    import React from "react";
    import { createRoot } from "react-dom/client";
    import KitchenClient from "./src/app/kitchen/KitchenClient";
    import { DEFAULT_KDS_COOKING_SETTINGS } from "./src/lib/kds-model";
    const now = Date.now();
    const make = (number, offset, kind, status, age) => {
      const id = number * 10 + offset;
      const addon = kind === "ADDON";
      return {
        taskId:id, orderId:id+1000, sessionId:number*10, tableId:number, tableNo:String(number), label:String(number),
        groupId:null, sessionKind:"DINE_IN", orderedAtMs:now-age, confirmedAtMs:now-age,
        orderBundleKey:null, cookingWindowKey:null, kind:kind === "POT" ? "POT" : "SOLO",
        compatibilityKey:"MENU:"+id, cookSignature:"", status, completionTimer:true, simpleCook:addon,
        simpleCookUndoUntilMs:null, postCookTimerEligible:false, postCookTimerMinutes:null, postCookTimerStartedAtMs:null,
        completionRequestedAtMs:null, completionRequestId:null, completionRequestScope:null, completionRequestCommand:null,
        completionCountdownSeconds:null, pendingPostCookTimerMinutes:null, startedAtMs:status === "COOKING" ? now-30000 : null,
        completedAtMs:null, changedAtMs:now-30000, previousStatus:"WAITING", bulkStartId:null, joinedPotTaskId:null,
        startSource:"MENU", startUndoWindowMs:3000, cancelled:false, partiallyCancelled:false, orderNote:null,
        items:[{itemId:id+10000, name:kind === "POT" ? "찌개" : addon ? "두부추가" : "계란말이",
          qty:1, kind:kind === "POT" ? "POT" : "SOLO", kdsKind:kind, kdsGroupKey:null, completionTimer:true, note:null, options:[]}]
      };
    };
    const tasks = [[9,300000],[5,60000],[10,180000]].flatMap(([number,age]) =>
      [make(number,1,"POT","COOKING",age),make(number,2,"SOLO","COOKING",age),make(number,3,"ADDON","WAITING",age)]);
    window.__cardFixture = {tasks, tableOrder:{90:0,50:1,100:2}, reads:0};
    localStorage.setItem("tdk-kds-touch-sound-enabled","off");
    window.fetch = async input => {
      if (String(input) !== "/api/kitchen") throw Error("Unexpected fixture request: "+input);
      window.__cardFixture.reads++;
      return Response.json({success:true,tasks:window.__cardFixture.tasks,tableOrder:window.__cardFixture.tableOrder,
        partyOrder:{},spicyAlerts:[],arrivalSound:{enabled:false},cookingSettings:DEFAULT_KDS_COOKING_SETTINGS,
        completionCountdownSeconds:3,completedTimeShrinkStartMinutes:1,orderBundleSettings:{enabled:false,minutes:3},serverNowMs:Date.now()});
    };
    createRoot(document.getElementById("root")).render(<KitchenClient staffName="카드 순서 검증" />);
  `;
  const compiled = await build({
    stdin: { contents: entry, loader: "tsx", resolveDir: process.cwd(), sourcefile: "kds-card-preview.tsx" },
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", target: "chrome120",
    tsconfig: resolve("tsconfig.json"), define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "preview-router", setup(builder) {
      builder.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "router", namespace: "preview" }));
      builder.onLoad({ filter: /.*/, namespace: "preview" }, () => ({ contents: "export const useRouter = () => ({ refresh() {} });" }));
    } }],
  });
  const cssFiles = (await readdir(".next/static/chunks")).filter(file => file.endsWith(".css"));
  assert.ok(cssFiles.length, "existing project CSS must be built");
  const css = (await Promise.all(cssFiles.map(file => readFile(resolve(".next/static/chunks", file), "utf8")))).join("\n");
  const script = compiled.outputFiles[0].text;
  const server = createServer((request, response) => {
    if (request.url === "/preview.js") { response.setHeader("Content-Type", "text/javascript"); response.end(script); }
    else if (request.url === "/preview.css") { response.setHeader("Content-Type", "text/css"); response.end(css); }
    else { response.setHeader("Content-Type", "text/html"); response.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/preview.css"><div id="root"></div><script src="/preview.js"></script>'); }
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const base = new URL("http://127.0.0.1:" + server.address().port);
  const cards = "[...document.querySelectorAll('section')].filter(section=>section.querySelector('[data-kds-box-task]'))";
  const labels = `${cards}.map(section=>section.querySelector('[data-kds-table-session] strong').textContent.trim())`;
  const tab = name => `[...document.querySelectorAll('button[aria-pressed]')].find(button=>button.textContent.trim().startsWith('${name} '))`;
  try {
    await withPromotionChrome({ base, cookie: "preview=1" }, async ({ navigate, wait, evaluate, click, screenshot }) => {
      const verify = async (expected, label) => {
        await wait(`JSON.stringify(${labels}) === ${JSON.stringify(JSON.stringify(expected))}`, label + " final order");
        const actual = await evaluate(`${cards}.map(section=>({
          label:section.querySelector('[data-kds-table-session] strong').textContent.trim(),
          card:getComputedStyle(section).backgroundColor,
          boxes:[...section.querySelectorAll('[data-kds-box-task]')].map(box=>getComputedStyle(box).backgroundColor),
          cooking:[...section.querySelectorAll('[data-kds-menu-task]')].filter(button=>button.textContent.includes('찌개')||button.textContent.includes('계란말이')).map(button=>getComputedStyle(button).backgroundColor)
        }))`);
        for (const [index, card] of actual.entries()) {
          const light = index % 2 === 0 ? "rgb(238, 245, 255)" : "rgb(246, 238, 255)";
          const strong = index % 2 === 0 ? "rgb(37, 99, 235)" : "rgb(124, 58, 237)";
          assert.equal(card.card, light);
          assert.equal(card.boxes.length, 3);
          assert.ok(card.boxes.every(color => color === (rowBefore ? light : "rgba(0, 0, 0, 0)")), "row decorations are transparent after cleanup");
          assert.equal(card.cooking.length, 2);
          assert.ok(card.cooking.every(color => color === strong), "pot and egg share the card cooking color");
        }
        console.log("PASS Chrome card order", label, JSON.stringify(actual));
      };
      await navigate("/tdkkds");
      await verify(["9", "5", "10"], "kitchen blue-purple-blue");
      await navigate("/tdkkds");
      await verify(["9", "5", "10"], "reload retains rendered order colors");
      const measureRows = () => evaluate(`(() => {
        const describe = element => {
          const style = getComputedStyle(element), rect = element.getBoundingClientRect();
          return { x:rect.x, y:rect.y, width:rect.width, height:rect.height, background:style.backgroundColor,
            border:style.borderTopWidth, radius:style.borderTopLeftRadius, shadow:style.boxShadow,
            fontSize:style.fontSize, fontWeight:style.fontWeight, padding:style.padding,
            clickTarget:element.tagName === 'BUTTON' ? document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)?.closest('button') === element : null };
        };
        return ${cards}.map(section => {
          const grid = section.querySelector('.kds-task-row'), style = getComputedStyle(grid);
          return { label:section.querySelector('[data-kds-table-session] strong').textContent.trim(),
            rowGap:style.rowGap, columnGap:style.columnGap, table:describe(section.querySelector('[data-kds-table-session]')),
            rows:[...section.querySelectorAll('[data-kds-box-task]')].map(box => {
              const id = box.getAttribute('data-kds-box-task');
              return { box:describe(box), menu:describe(section.querySelector('[data-kds-menu-task="'+id+'"]')),
                status:describe(section.querySelector('[data-kds-status-task="'+id+'"]')) };
            }) };
        });
      })()`);
      const layout = await measureRows();
      if (rowBefore) {
        await writeFile(".codex-backups/kds-menu-row-before.json", JSON.stringify(layout, null, 2));
        await screenshot(".codex-backups/kds-menu-row-before.png");
        console.log("PASS before capture: original 8px row gap and decorated row boxes");
        return;
      }
      const before = await readFile(".codex-backups/kds-menu-row-before.json", "utf8").then(JSON.parse).catch(error => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      for (const [cardIndex, card] of layout.entries()) {
        assert.equal(card.rowGap, "6px"); assert.equal(card.columnGap, "8px");
        for (const [rowIndex, current] of card.rows.entries()) {
          assert.equal(current.box.border, "0px"); assert.equal(current.box.radius, "0px");
          assert.equal(current.box.background, "rgba(0, 0, 0, 0)"); assert.equal(current.box.shadow, "none");
          assert.equal(current.menu.border, "2px"); assert.equal(current.status.border, "1px");
          assert.equal(current.menu.clickTarget, true); assert.equal(current.status.clickTarget, true);
          if (before) for (const button of ["menu", "status"]) for (const key of ["x", "width", "height", "background", "border", "radius", "shadow", "fontSize", "fontWeight", "padding"]) {
            assert.equal(current[button][key], before[cardIndex].rows[rowIndex][button][key], button + " preserved: " + key);
          }
          if (rowIndex) assert.equal(current.menu.y - (card.rows[rowIndex - 1].menu.y + card.rows[rowIndex - 1].menu.height), 6);
        }
        assert.equal(card.table.y, card.rows[0].menu.y);
        assert.equal(card.table.height, card.rows.at(-1).menu.y + card.rows.at(-1).menu.height - card.table.y);
      }
      if (!before) console.log("No before snapshot: historical button size/style comparison skipped; current layout checks still ran");
      await writeFile(".codex-backups/kds-menu-row-after.json", JSON.stringify(layout, null, 2));
      await screenshot(".codex-backups/kds-menu-row-after.png");
      console.log("PASS row cleanup: transparent borderless row decoration, 6px vertical / 8px horizontal gaps, unchanged menu/status button size and style");
      await evaluate("window.__rowOriginal = window.__cardFixture.tasks; window.__cardFixture.tasks = window.__rowOriginal.filter(task=>task.taskId % 10 === 1)");
      await wait(`${cards}.every(section=>section.querySelectorAll('[data-kds-box-task]').length === 1)`, "single menu cards");
      for (const card of await measureRows()) assert.equal(card.table.height, card.rows[0].menu.height);
      await screenshot(".codex-backups/kds-menu-row-single.png");
      await evaluate(`window.__cardFixture.tasks = window.__rowOriginal.map(task => task.taskId % 10 === 1
        ? {...task,status:'DONE',completedAtMs:Date.now()-5000}
        : task.taskId % 10 === 2 ? {...task,completionRequestScope:'TASK',completionRequestId:'layout-preview',completionRequestedAtMs:Date.now()+60000,completionCountdownSeconds:3} : task)`);
      await wait("document.querySelector('[data-kds-menu-task=\"91\"]')?.classList.contains('text-slate-400') && document.querySelector('[data-kds-status-task=\"92\"]')?.lastElementChild.textContent === '완료중'", "completed and completing layouts");
      const completedColors = await evaluate(`({ menu: getComputedStyle(document.querySelector('[data-kds-menu-task="91"]')).color,
        status: getComputedStyle(document.querySelector('[data-kds-status-task="91"]')).color })`);
      const slate400 = await evaluate(`(() => { const sample = document.createElement('span'); sample.className = 'text-slate-400';
        document.body.append(sample); const color = getComputedStyle(sample).color; sample.remove(); return color; })()`);
      assert.equal(completedColors.menu, slate400);
      assert.equal(completedColors.status, slate400);
      for (const card of await measureRows()) {
        assert.equal(card.rowGap, "6px");
        for (const item of card.rows) {
          assert.equal(item.box.border, "0px"); assert.equal(item.menu.height, item.status.height);
        }
      }
      await screenshot(".codex-backups/kds-menu-row-states.png");
      await evaluate("window.__cardFixture.tasks = window.__rowOriginal");
      await wait("!document.querySelector('[data-kds-menu-task=\"91\"]')?.classList.contains('text-slate-400') && document.querySelector('[data-kds-status-task=\"92\"]')?.textContent.includes('조리중')", "restore cooking fixture");
      console.log("PASS single/multiple menu and waiting/cooking/completing/completed card layouts");
      await screenshot(".codex-backups/kds-card-order-kitchen.png");
      await click(tab("매장"));
      await verify(["5", "10", "9"], "store independently alternates in its own order");
      await screenshot(".codex-backups/kds-card-order-store.png");
      await click(tab("주방"));
      await verify(["9", "5", "10"], "back to kitchen");
      await evaluate("window.__cardFixture.tasks = window.__cardFixture.tasks.filter(task=>task.tableNo !== '9')");
      await verify(["5", "10"], "front removed: survivors blue-purple");
      await screenshot(".codex-backups/kds-card-order-front-removed.png");
      await click(tab("매장"));
      await verify(["5", "10"], "store after removal");
      await evaluate("window.__cardFixture.tasks = window.__rowOriginal.filter(task => task.tableNo !== '10').map(task => ({...task, groupId:77}))");
      await wait(`${cards}.length === 1`, "two physical tables share one party");
      const sharedColors = await evaluate(`[...document.querySelectorAll('[data-kds-menu-task]')].filter(button => button.textContent.includes('찌개') || button.textContent.includes('계란말이')).map(button => getComputedStyle(button).backgroundColor)`);
      assert.ok(sharedColors.length >= 4);
      assert.ok(sharedColors.every(color => color === 'rgb(37, 99, 235)'));
      await screenshot(".codex-backups/kds-party-shared-color.png");
      console.log("PASS multiple physical tables in one party share blue");
      assert.ok(await evaluate("window.__cardFixture.reads >= 2"));
    });
  } finally {
    await new Promise(done => server.close(done));
  }
  console.log("PASS real KitchenClient + project CSS in Chrome; fixture API only, no server/API/DB changes");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await verifyBoxPalettes();
