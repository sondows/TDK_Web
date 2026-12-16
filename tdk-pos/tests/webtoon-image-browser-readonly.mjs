import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import { withPromotionChrome } from './promotion-admin-browser.mjs';
dotenv.config({ path: '.env.local', quiet: true });
assert.equal(process.env.DB_NAME, 'TDK_POS_TEST');
const base = new URL('http://127.0.0.1:3000');
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: 'TDK_POS_TEST', connectTimeout: 5000 });
const tag = `WBI_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
let staffId, trustId, sessionId;
try {
  const [[identity]] = await db.query('SELECT DATABASE() AS name'); assert.equal(identity.name, 'TDK_POS_TEST');
  const [toons] = await db.execute('SELECT webtoon_id,thumbnail_asset_id,content_json FROM webtoons WHERE webtoon_id=? AND qr_enabled=0 AND public_enabled=0', [3]);
  assert.equal(toons.length, 1);
  const [[server]] = await (await fetch(new URL('/api/db-test', base))).json().then(data => [data.result]);
  assert.equal(server.database_name, 'TDK_POS_TEST');
  const hash = value => createHash('sha256').update(value).digest('hex');
  const trust = randomBytes(32).toString('base64url'); const token = `admin.${randomBytes(32).toString('base64url')}`;
  let [result] = await db.execute("INSERT INTO staff (staff_code,name,role,is_active,admin_enabled) VALUES (?,?,'OWNER',1,1)", [tag, tag]); staffId = result.insertId;
  [result] = await db.execute("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)", [hash(trust), staffId]); trustId = result.insertId;
  [result] = await db.execute("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'ADMIN','ACTIVE')", [staffId, trustId, hash(token)]); sessionId = result.insertId;
  const cookie = `tdk_admin_session=${token}; tdk_adm_trust_${trustId}=${trust}`;
  await withPromotionChrome({ base, cookie }, async ({ navigate, wait, evaluate, button, click }) => {
    await navigate('/api/webtoons/images/01467451-6f79-4cf8-a8bb-55ff723ddd2b');
    await wait(`document.querySelector('img')?.naturalWidth > 0`, 'private image rendered in Chrome');
    console.log('Chrome authenticated private image rendered with natural size:', await evaluate(`({width:document.querySelector('img').naturalWidth,height:document.querySelector('img').naturalHeight})`));
    await navigate('/tdkadm/webtoons/3');
    await wait(`document.querySelectorAll('img[src^="/api/webtoons/images/"]').length === 11`, 'all image elements');
    await wait(`Array.from(document.querySelectorAll('img[src^="/api/webtoons/images/"]')).every(image => image.complete && image.naturalWidth > 0)`, 'all images loaded');
    const result = await evaluate(`fetch('/api/webtoons/images/01467451-6f79-4cf8-a8bb-55ff723ddd2b',{cache:'no-store'}).then(r=>({status:r.status,type:r.headers.get('content-type'),cache:r.headers.get('cache-control')}))`);
    assert.equal(result.status, 200); assert.match(result.type, /^image\/webp/); assert.match(result.cache, /no-store/);
    await click(button('미리보기'));
    await wait(`document.querySelectorAll('main.fixed img').length === 10 && Array.from(document.querySelectorAll('main.fixed img')).every(image => image.complete && image.naturalWidth > 0)`, 'reader images loaded');
    console.log('Chrome admin: thumbnail and 10 panels load; private reader loads; image HTTP 200 image/webp no-store.');
  });
} finally {
  if (sessionId) await db.execute('DELETE FROM staff_sessions WHERE staff_session_id=? AND staff_id=?', [sessionId, staffId]);
  if (trustId) await db.execute('DELETE FROM program_trust_tokens WHERE token_id=? AND enrolled_by_staff_id=?', [trustId, staffId]);
  if (staffId) await db.execute('DELETE FROM staff WHERE staff_id=? AND staff_code=?', [staffId, tag]);
  await db.end();
}
