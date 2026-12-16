import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import sharp from "sharp";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const base = "http://127.0.0.1:3000";
const tag = `W2B_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
const hash = value => createHash("sha256").update(value).digest("hex");
let staffId, trustId, sessionId, webtoonId, token, trust;
try {
  const [[identity]] = await db.query("SELECT DATABASE() AS name"); assert.equal(identity.name, "TDK_POS_TEST");
  const dbResult = await (await fetch(`${base}/api/db-test`)).json(); assert.equal(dbResult.result[0].database_name, "TDK_POS_TEST");
  token = `admin.${randomBytes(32).toString("base64url")}`; trust = randomBytes(32).toString("base64url");
  let [result] = await db.execute("INSERT INTO staff (staff_code,name,role,is_active,admin_enabled) VALUES (?,?,'OWNER',1,1)", [tag, tag]); staffId = result.insertId;
  [result] = await db.execute("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)", [hash(trust), staffId]); trustId = result.insertId;
  [result] = await db.execute("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'ADMIN','ACTIVE')", [staffId, trustId, hash(token)]); sessionId = result.insertId;
  const cookie = `tdk_admin_session=${token}; tdk_adm_trust_${trustId}=${trust}`;
  const request = (path, init = {}) => fetch(`${base}${path}`, { ...init, headers: { ...init.headers, cookie } });
  const create = await request("/api/admin/webtoons", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ titleKo: tag }) });
  assert.equal(create.status, 201); const { webtoon } = await create.json(); webtoonId = Number(webtoon.id); assert.equal(webtoon.sceneGapPx, 0);
  const image = await sharp({ create: { width: 32, height: 48, channels: 3, background: "white" } }).png().toBuffer();
  const form = new FormData(); form.set("file", new Blob([image], { type: "image/png" }), "test.png");
  const upload = await request(`/api/admin/webtoons/${webtoonId}/images`, { method: "POST", body: form }); assert.equal(upload.status, 200, await upload.clone().text()); const { asset } = await upload.json();
  const sceneId = randomUUID(), overlayId = randomUUID();
  const body = { revision: webtoon.revision, slug: webtoon.slug, titleKo: tag, thumbnailAssetId: asset.assetId, sceneGapPx: 25,
    panels: [{ id: sceneId, assetId: asset.assetId, captionKo: "한국어 자막", captionBox: { x: 10, y: 12, width: 70, height: 30, points: [{ x: 45, y: 12 }, { x: 69.75, y: 20.79 }, { x: 80, y: 27 }, { x: 69.75, y: 33.21 }, { x: 45, y: 42 }, { x: 20.25, y: 33.21 }, { x: 10, y: 27 }, { x: 20.25, y: 20.79 }], fontSize: 4, bold: true, color: "#000000" }, overlays: [{ id: overlayId, kind: "BUBBLE", textKo: "말풍선", x: 10, y: 10, width: 60, fontSize: 3, align: "center", color: "#000000", bubbleEnabled: true, bubbleColor: "#ffffff" }] }],
    translations: { captions: { [sceneId]: { en: { text: "English caption", sourceHash: null } } }, overlays: {}, title: {} } };
  const saved = await request(`/api/admin/webtoons/${webtoonId}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); assert.equal(saved.status, 200);
  const detail = await (await request(`/api/admin/webtoons/${webtoonId}`)).json();
  assert.equal(detail.webtoon.sceneGapPx, 25);
  assert.equal(detail.webtoon.panels[0].captionKo, "한국어 자막"); assert.equal(detail.webtoon.panels[0].overlays[0].textKo, "말풍선");
  assert.deepEqual(detail.webtoon.panels[0].captionBox, body.panels[0].captionBox);
  assert.equal(detail.webtoon.translations.captions[sceneId].en.text, "English caption"); assert.equal(detail.webtoon.translations.captions[sceneId].en.sourceHash, hash("한국어 자막"));
  if (process.env.WEBTOON_BROWSER_VERIFY === "1") await withPromotionChrome({ base: new URL(base), cookie }, async ({ navigate, wait, evaluate, screenshot }) => {
    await navigate(`/tdkadm/webtoons/${webtoonId}`);
    await wait(`!!document.querySelector('button[aria-label^="말풍선 위치"]')`, "caption editor entry point");
    await evaluate(`document.querySelector('button[aria-label^="말풍선 위치"]').click()`);
    await wait(`!!document.querySelector('[role="dialog"] [aria-label="한국어 자막"] span')`, "live polygon caption preview");
    const preview = await evaluate(`(() => { const box = document.querySelector('[role="dialog"] [aria-label="한국어 자막"]'); const line = box?.querySelector('span'); const rect = line?.getBoundingClientRect(); return { text: line?.textContent, fontSize: getComputedStyle(line).fontSize, visible: !!rect && rect.width > 0 && rect.height > 0 }; })()`);
    assert.equal(preview.text, "한국어 자막"); assert.ok(Number.parseFloat(preview.fontSize) >= 8); assert.equal(preview.visible, true);
    await screenshot(".codex-backups/webtoon-2d-3a-caption.png");
    console.log("Chrome ADM polygon caption preview:", JSON.stringify(preview));
  });
  for (const invalidGap of [-5, 26, 105]) {
    const invalid = await request(`/api/admin/webtoons/${webtoonId}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, revision: detail.webtoon.revision, sceneGapPx: invalidGap }) });
    assert.equal(invalid.status, 400);
  }
  const privateImage = await fetch(`${base}/api/webtoons/images/${asset.assetId}`); assert.equal(privateImage.status, 404); assert.match(privateImage.headers.get("cache-control"), /no-store/);
  const adminImage = await request(`/api/webtoons/images/${asset.assetId}`); assert.equal(adminImage.status, 200); assert.match(adminImage.headers.get("content-type"), /image\/webp/);
  console.log("TEST API: scene caption and overlay round trip, translation source hash, private image and admin access PASS");
} finally {
  if (webtoonId && token && trust) {
    const path = `${base}/api/admin/webtoons/${webtoonId}`;
    const cookie = `tdk_admin_session=${token}; tdk_adm_trust_${trustId}=${trust}`;
    const detail = await fetch(path, { headers: { cookie } }).then(response => response.json()).catch(() => null);
    if (detail?.webtoon?.titleKo === tag) {
      const deleted = await fetch(path, { method: "DELETE", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ revision: detail.webtoon.revision }) });
      if (!deleted.ok) console.error(`Temporary webtoon ${webtoonId} cleanup failed: HTTP ${deleted.status}`);
    }
  }
  if (sessionId) await db.execute("DELETE FROM staff_sessions WHERE staff_session_id=? AND staff_id=?", [sessionId, staffId]);
  if (trustId) await db.execute("DELETE FROM program_trust_tokens WHERE token_id=? AND enrolled_by_staff_id=?", [trustId, staffId]);
  if (staffId) await db.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId, tag]);
  await db.end();
}
