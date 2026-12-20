import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { verifyPromotionInBrowser } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL(process.env.TDK_PROMOTION_TEST_BASE_URL ?? "http://localhost:3000");
assert.equal(base.href, base.origin + "/");
assert.ok(base.protocol === "http:" && ["127.0.0.1", "localhost"].includes(base.hostname));
const readiness = await fetch(new URL("/api/db-test", base), { signal: AbortSignal.timeout(10000) });
assert.equal((await readiness.json()).result?.[0]?.database_name, "TDK_POS_TEST");
const connection = await mysql.createConnection({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST",
});
const tag = "ZZPROMO" + randomBytes(5).toString("hex");
const hash = value => createHash("sha256").update(value).digest("hex");
const query = async (sql, params = []) => (await connection.execute(sql, params))[0];
const api = "/api/admin/promotions";
const fixtures = [];
let manager;
let menuId;
let sessionId;

async function createAdmin(role) {
  const trust = randomBytes(32).toString("base64url");
  const session = "admin." + randomBytes(32).toString("base64url");
  const code = tag + role;
  const staffId = (await query(
    "INSERT INTO staff (staff_code,name,role,is_active,admin_enabled) VALUES (?,?,?,1,1)", [code, tag, role],
  )).insertId;
  const fixture = { code, staffId };
  fixtures.push(fixture);
  fixture.trustId = (await query(
    "INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)",
    [hash(trust), staffId],
  )).insertId;
  fixture.sessionId = (await query(
    "INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'ADMIN','ACTIVE')",
    [staffId, fixture.trustId, hash(session)],
  )).insertId;
  return `tdk_admin_session=${session}; tdk_adm_trust_${fixture.trustId}=${trust}`;
}

async function request(path, { method = "GET", body, cookie = manager, origin = base.origin } = {}) {
  const response = await fetch(new URL(path, base), {
    method, redirect: "manual", signal: AbortSignal.timeout(30000),
    headers: { ...(cookie && { cookie }), ...(body && { origin, "content-type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

function expect(response, status, code) {
  assert.equal(response.status, status, JSON.stringify(response.data));
  if (code) assert.equal(response.data.code, code);
  return response.data;
}

const detail = id => `${api}/${id}`;
const post = body => request(api, { method: "POST", body });
const patch = (id, body) => request(detail(id), { method: "PATCH", body });
const preview = (promotion, quantity) => request(api + "/preview", { method: "POST", body: { promotion, quantity } });

try {
  assert.equal((await query("SELECT DATABASE() AS name"))[0].name, "TDK_POS_TEST");
  manager = await createAdmin("MANAGER");
  const staff = await createAdmin("STAFF");
  const category = (await query("SELECT category_id FROM menu_categories WHERE is_active=1 LIMIT 1"))[0];
  assert.ok(category, "An active test menu category is required");
  menuId = Number((await query(
    "INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible,kds_visible) VALUES (?,?,?,1000,1,0,0)",
    [tag, "김가루 " + tag, category.category_id],
  )).insertId);
  const input = { name: tag + " 2+1", menuId, kind: "N_PLUS_M", enabled: true,
    startsAt: null, endsAt: null, buyQuantity: 2, rewardQuantity: 1 };

  expect(await request(api, { method: "POST", body: input, cookie: null }), 401, "UNAUTHENTICATED");
  expect(await request(api, { method: "POST", body: input, cookie: staff }), 403, "FORBIDDEN");
  expect(await request(api, { method: "POST", body: input, origin: "https://example.invalid" }), 403, "ORIGIN_DENIED");
  expect(await request(api, { cookie: staff }), 403, "FORBIDDEN");
  expect(await post({ ...input, kind: "UNKNOWN" }), 400, "INVALID_KIND");
  expect(await post({ ...input, buyQuantity: 0 }), 400, "INVALID_QUANTITY");
  expect(await post({ ...input, kind: "AMOUNT", value: 1001 }), 400, "INVALID_VALUE");
  expect(await post({ ...input, kind: "PERCENT", value: 101 }), 400, "INVALID_VALUE");
  expect(await post({ ...input, kind: "FIXED_PRICE", value: -1 }), 400, "INVALID_VALUE");
  expect(await post({ ...input, kind: "FIXED_PRICE", value: 1001 }), 400, "INVALID_VALUE");
  expect(await post({ ...input, menuId: 0 }), 400, "INVALID_MENU");
  expect(await preview(input, 0), 400, "INVALID_QUANTITY");

  const concurrent = await Promise.all([post(input), post({ ...input, name: tag + " race" })]);
  assert.deepEqual(concurrent.map(response => response.status).sort(), [201, 409]);
  expect(concurrent.find(response => response.status === 409), 409, "PROMOTION_OVERLAP");
  const first = expect(concurrent.find(response => response.status === 201), 201).promotion;
  let current = first;
  const read = async () => expect(await request(detail(first.id)), 200).promotion;
  assert.equal((await read()).active, true);
  const listing = expect(await request(api), 200);
  assert.equal(listing.promotions.find(item => item.id === first.id).revision, 1);
  assert.equal(listing.menus.find(menu => menu.id === menuId).price, 1000);
  assert.equal((await query("SELECT COUNT(*) AS total FROM promotion_events WHERE promotion_id=?", [first.id]))[0].total, 0);

  for (const [quantity, discount] of [[1, 0], [2, 0], [3, 1000], [4, 1000], [6, 2000]]) {
    const sample = expect(await preview(input, quantity), 200);
    assert.equal(sample.result.gross, quantity * 1000);
    assert.equal(sample.result.discount, discount);
    assert.equal(sample.result.finalAmount, quantity * 1000 - discount);
  }
  for (const { quantity, discount, ...sample } of [
    { kind: "N_PLUS_M", buyQuantity: 1, rewardQuantity: 1, quantity: 2, discount: 1000 },
    { kind: "N_PLUS_M", buyQuantity: 3, rewardQuantity: 1, quantity: 4, discount: 1000 },
    { kind: "AMOUNT", value: 200, quantity: 3, discount: 600 },
    { kind: "PERCENT", value: 10, quantity: 3, discount: 300 },
    { kind: "FIXED_PRICE", value: 750, quantity: 3, discount: 750 },
  ]) {
    assert.equal(expect(await preview({ ...input, ...sample }, quantity), 200).result.discount, discount);
    expect(await post({ ...input, ...sample, enabled: false }), 201);
  }
  assert.equal((await query("SELECT COUNT(*) AS total FROM promotion_events WHERE menu_id=?", [menuId]))[0].total, 0);
  expect(await post({ ...input, name: tag + " duplicate" }), 409, "PROMOTION_OVERLAP");

  sessionId = (await query(
    "INSERT INTO table_sessions (status,session_kind,note) VALUES ('CANCELLED','DINE_IN',?)", [tag],
  )).insertId;
  const [firstVersion] = await query("SELECT rule_snapshot FROM promotion_versions WHERE promotion_id=? AND revision=1", [first.id]);
  await query(`INSERT INTO promotion_events (request_key,promotion_id,session_id,menu_id,rule_snapshot,price_snapshot,
    discounted_quantity,discount_delta,event_type) VALUES (?,?,?,?,?,?,1,1000,'APPLY')`,
    [tag, first.id, sessionId, menuId, firstVersion.rule_snapshot, JSON.stringify({ unitPrice: 1000, quantity: 3 })]);
  const history = () => query("SELECT rule_snapshot,price_snapshot,discount_delta FROM promotion_events WHERE request_key=?", [tag]);
  const before = await history();

  expect(await patch(first.id, { ...input, revision: 99 }), 409, "REVISION_CONFLICT");
  expect(await request(detail(first.id), { method: "PATCH", body: { enabled: false, revision: 1 }, cookie: staff }), 403, "FORBIDDEN");
  const period = { startsAt: "2090-12-01T11:00:17+09:00", endsAt: "2090-12-31T21:00:19+09:00" };
  current = expect(await patch(first.id, { ...input, ...period, name: tag + " edit", buyQuantity: 3, revision: 1 }), 200).promotion;
  assert.equal(current.revision, 2);
  assert.equal(current.startsAt, period.startsAt);
  assert.equal(current.status, "SCHEDULED");
  expect(await post({ ...input, ...period, startsAt: "2090-12-31T21:00:18+09:00", endsAt: null }), 409, "PROMOTION_OVERLAP");
  const adjacent = expect(await post({ ...input, name: tag + " adjacent", startsAt: period.endsAt }), 201).promotion;
  assert.equal(adjacent.status, "SCHEDULED");

  current = expect(await patch(first.id, { enabled: false, revision: current.revision }), 200).promotion;
  assert.equal(current.status, "DISABLED");
  current = expect(await patch(first.id, { enabled: true, revision: current.revision }), 200).promotion;
  assert.equal(current.status, "SCHEDULED");
  current = expect(await patch(first.id, { ...input, ...period, kind: "FIXED_PRICE", value: 750,
    revision: current.revision }), 200).promotion;
  await query("UPDATE menus SET price=700 WHERE menu_id=? AND menu_code=?", [menuId, tag]);
  assert.equal((await read()).status, "PRICE_CHANGED");
  await query("UPDATE menus SET is_active=0 WHERE menu_id=? AND menu_code=?", [menuId, tag]);
  assert.equal((await read()).status, "MENU_INACTIVE");
  current = expect(await patch(first.id, { enabled: false, revision: current.revision }), 200).promotion;
  assert.equal(current.status, "DISABLED");
  expect(await patch(first.id, { enabled: true, revision: current.revision }), 400, "INVALID_MENU");
  await query("UPDATE menus SET price=1000,is_active=1 WHERE menu_id=? AND menu_code=?", [menuId, tag]);
  expect(await patch(adjacent.id, { enabled: false, revision: adjacent.revision }), 200);
  const replacement = expect(await post({ ...input, name: tag + " replacement" }), 201).promotion;
  expect(await patch(first.id, { enabled: true, revision: current.revision }), 409, "PROMOTION_OVERLAP");
  expect(await patch(replacement.id, { enabled: false, revision: replacement.revision }), 200);
  const versions = await query("SELECT revision,rule_snapshot FROM promotion_versions WHERE promotion_id=? ORDER BY revision", [first.id]);
  assert.deepEqual(versions.map(row => row.revision), [1, 2, 3, 4, 5, 6]);
  assert.equal(versions[0].rule_snapshot, firstVersion.rule_snapshot);
  assert.equal(JSON.parse(versions[1].rule_snapshot).buyQuantity, 3);
  assert.deepEqual(await history(), before);
  assert.equal(Number(before[0].discount_delta), 1000);
  assert.equal(JSON.parse(before[0].price_snapshot).unitPrice, 1000);
  const always = expect(await patch(first.id, { ...input, enabled: false, startsAt: null, endsAt: null, revision: current.revision }), 200).promotion;
  assert.equal(always.startsAt, null);
  assert.equal(always.endsAt, null);
  assert.equal((await read()).startsAt, null);
  assert.equal((await read()).endsAt, null);
  assert.deepEqual(await history(), before);
  if (!process.argv.includes("--api-only")) {
    const menuPage = await fetch(new URL("/tdkadm/menus", base), { headers: { cookie: manager }, redirect: "manual", signal: AbortSignal.timeout(30000) });
    assert.equal(menuPage.status, 200);
  }
  console.log("PASS HTTP/DB: access, settings, overlap, preview, version and applied snapshot preservation");

  if (process.argv.includes("--browser")) {
    await verifyPromotionInBrowser({ base, cookie: manager, menuId, name: tag + " Chrome 2+1", direct: process.argv.includes("--api-only") });
    console.log("PASS Chrome: ADM navigation, 2+1 preview, creation, edit, stop and restart");
  }
} finally {
  try {
    await connection.beginTransaction();
    await query("DELETE FROM promotion_events WHERE request_key=?", [tag]);
    if (menuId !== undefined) {
      await query("DELETE v FROM promotion_versions v JOIN promotions p USING (promotion_id) WHERE p.menu_id=? AND p.name LIKE ?",
        [menuId, tag + "%"]);
      await query("DELETE FROM promotions WHERE menu_id=? AND name LIKE ?", [menuId, tag + "%"]);
      await query("DELETE FROM menus WHERE menu_id=? AND menu_code=?", [menuId, tag]);
    }
    if (sessionId !== undefined) await query("DELETE FROM table_sessions WHERE session_id=? AND note=?", [sessionId, tag]);
    for (const fixture of fixtures) {
      if (fixture.sessionId !== undefined) await query("DELETE FROM staff_sessions WHERE staff_session_id=?", [fixture.sessionId]);
      if (fixture.trustId !== undefined) await query("DELETE FROM program_trust_tokens WHERE token_id=?", [fixture.trustId]);
      await query("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [fixture.staffId, fixture.code]);
    }
    await connection.commit();
    console.log("PASS cleanup: synthetic TEST data removed");
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    await connection.end();
  }
}
