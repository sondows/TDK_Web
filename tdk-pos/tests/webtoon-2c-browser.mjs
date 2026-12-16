import assert from "node:assert/strict";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";
const base = new URL("http://127.0.0.1:3000");
const db = await fetch(new URL("/api/db-test", base)).then(response => response.json());
assert.equal(db.result[0].database_name, "TDK_POS_TEST");
await withPromotionChrome({ base, cookie: "webtoon_test=1", viewport: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true } }, async ({ navigate, wait, evaluate, screenshot }) => {
  await navigate("/qrorder");
  await wait(`document.querySelector('[data-qr-bottom-nav]')?.querySelectorAll('a,button').length === 4`, "four history navigation controls");
  const controls = await evaluate(`[...document.querySelector('[data-qr-bottom-nav]').querySelectorAll('a,button')].map(item => item.textContent.trim())`);
  console.log("QR history menu:", JSON.stringify(controls));
  await screenshot(".codex-backups/webtoon-2c-history.png");
  console.log("Screenshot: .codex-backups/webtoon-2c-history.png");
});
