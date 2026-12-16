import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL("http://127.0.0.1:3000");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
const tag = `OPH_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
let categoryId, menuId, emptyMenuId, groupId, optionId, option2Id, waitId, visitorId, staffId, trustId, staffSessionId, tableId, sessionId, acceptedOrderId;
const call = async (path, body, cookie, method = "POST") => {
  const response = await fetch(new URL(path, base), { method, headers: { origin: base.origin, ...(body && { "content-type": "application/json" }), ...(cookie && { cookie }) },
    ...(body && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(30000) });
  return { response, json: await response.json() };
};
try {
  const [[identity]] = await db.query("SELECT DATABASE() AS name");
  assert.equal(identity.name, "TDK_POS_TEST");
  const server = await (await fetch(new URL("/api/db-test", base))).json();
  assert.equal(server.result[0].database_name, "TDK_POS_TEST");
  let result;
  [result] = await db.execute("INSERT INTO menu_categories (pos_name,is_active) VALUES (?,1)", [tag]); categoryId = Number(result.insertId);
  [result] = await db.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,1000,1,1)", [tag,tag,categoryId]); menuId = Number(result.insertId);
  [result] = await db.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,500,1,1)", [`${tag}E`,`${tag}E`,categoryId]); emptyMenuId = Number(result.insertId);
  [result] = await db.execute("INSERT INTO modifier_groups (pos_name,min_select,max_select,is_required,is_active) VALUES (?,1,1,1,1)", [tag]); groupId = Number(result.insertId);
  [result] = await db.execute("INSERT INTO modifier_options (modifier_group_id,pos_name,qr_description,kitchen_description,price_delta,is_active) VALUES (?,'기존','고객 안내','주방 지시',0,1)", [groupId]); optionId = Number(result.insertId);
  [result] = await db.execute("INSERT INTO modifier_options (modifier_group_id,pos_name,qr_description,kitchen_description,price_delta,is_active) VALUES (?,'다른 선택','다른 안내','다른 조리',0,1)", [groupId]); option2Id = Number(result.insertId);
  await db.execute("INSERT INTO menu_modifier_groups (menu_id,modifier_group_id,pos_choice_default_option_id) VALUES (?,?,?)", [menuId,groupId,optionId]);
  const catalog = async () => (await (await fetch(new URL("/api/qr/menu-catalog", base))).json()).menus.find(menu => menu.menuId === menuId);
  const initial = await catalog(); assert.match(initial.optionRevision, /^[a-f0-9]{64}$/);
  await db.execute("UPDATE modifier_options SET kitchen_description='변경된 지시' WHERE modifier_option_id=?", [optionId]);
  const line = revision => ({ menuId, qty: 1, optionRevision: revision, options: [{ modifierOptionId: optionId, qty: 1 }] });
  const stale = await call("/api/qr/wait-orders", { requestId: randomUUID(), source: "WAITING", cart: [line(initial.optionRevision)] });
  assert.equal(stale.response.status, 409); assert.equal(stale.json.code, "OPTION_CHANGED");
  const refreshed = await catalog(); assert.notEqual(refreshed.optionRevision, initial.optionRevision);
  const emptyMenu = (await (await fetch(new URL("/api/qr/menu-catalog", base))).json()).menus.find(menu => menu.menuId === emptyMenuId);
  const emptyLine = { menuId: emptyMenuId, qty: 1, optionRevision: emptyMenu.optionRevision, options: [] };
  const created = await call("/api/qr/wait-orders", { requestId: randomUUID(), source: "WAITING", cart: [line(refreshed.optionRevision), emptyLine] });
  assert.equal(created.response.status, 200, JSON.stringify(created.json)); waitId = created.json.waitOrderId;
  const [[wait]] = await db.execute("SELECT visitor_id FROM qr_wait_orders WHERE wait_order_id=?", [waitId]); visitorId = Number(wait.visitor_id);
  const cookies = created.response.headers.getSetCookie().map(value => value.split(";", 1)[0]).join("; ");
  const [[saved]] = await db.execute("SELECT option_ids_json AS data,option_snapshot_version AS version FROM qr_wait_order_items WHERE wait_order_id=? AND menu_id=?", [waitId,menuId]);
  assert.equal(Number(saved.version), 1); assert.equal(JSON.parse(saved.data)[0].snapshot.kitchenDescription, "변경된 지시");
  const [[emptySaved]] = await db.execute("SELECT option_ids_json AS data,option_snapshot_version AS version FROM qr_wait_order_items WHERE wait_order_id=? AND menu_id=?", [waitId,emptyMenuId]);
  assert.equal(Number(emptySaved.version), 1); assert.equal(emptySaved.data, "[]");
  const get = await call(`/api/qr/wait-orders/${waitId}`, undefined, cookies, "GET");
  assert.equal(get.response.status, 200); assert.doesNotMatch(JSON.stringify(get.json), /변경된 지시|kitchenDescription|snapshot/);
  const update = await call(`/api/qr/wait-orders/${waitId}`, { version: get.json.order.version, cart: [{ ...line(refreshed.optionRevision), qty: 2 },emptyLine] }, cookies, "PATCH");
  assert.equal(update.response.status, 200, JSON.stringify(update.json));
  const [[after]] = await db.execute("SELECT option_ids_json AS data,quantity FROM qr_wait_order_items WHERE wait_order_id=? AND menu_id=?", [waitId,menuId]);
  assert.equal(after.data, saved.data); assert.equal(Number(after.quantity), 2);
  const changedLine = { ...line(refreshed.optionRevision), qty: 2, options: [{ modifierOptionId: option2Id, qty: 1 }] };
  const changed = await call(`/api/qr/wait-orders/${waitId}`, { version: get.json.order.version + 1, cart: [changedLine,emptyLine] }, cookies, "PATCH");
  assert.equal(changed.response.status, 200, JSON.stringify(changed.json));
  const [[newChoice]] = await db.execute("SELECT option_ids_json AS data FROM qr_wait_order_items WHERE wait_order_id=? AND menu_id=?", [waitId,menuId]);
  assert.equal(JSON.parse(newChoice.data)[0].snapshot.kitchenDescription, "다른 조리");
  const reverted = await call(`/api/qr/wait-orders/${waitId}`, { version: get.json.order.version + 2, cart: [{ ...line(refreshed.optionRevision), qty: 2 },emptyLine] }, cookies, "PATCH");
  assert.equal(reverted.response.status, 200, JSON.stringify(reverted.json));
  await db.execute("UPDATE modifier_options SET is_active=0 WHERE modifier_option_id=?", [optionId]);
  await db.execute("DELETE FROM menu_modifier_groups WHERE menu_id=? AND modifier_group_id=?", [menuId,groupId]);
  await db.execute("INSERT INTO menu_modifier_groups (menu_id,modifier_group_id,pos_choice_default_option_id) VALUES (?,?,?)", [emptyMenuId,groupId,optionId]);
  const afterUnlink = await call(`/api/qr/wait-orders/${waitId}`, { version: get.json.order.version + 3, cart: [{ ...line(refreshed.optionRevision), qty: 3 },emptyLine] }, cookies, "PATCH");
  assert.equal(afterUnlink.response.status, 200, JSON.stringify(afterUnlink.json));
  const [[final]] = await db.execute("SELECT option_ids_json AS data,quantity FROM qr_wait_order_items WHERE wait_order_id=? AND menu_id=?", [waitId,menuId]);
  assert.equal(final.data, saved.data); assert.equal(Number(final.quantity), 3);
  const detached = await call("/api/qr/wait-orders", { requestId: randomUUID(), source: "WAITING", cart: [line(refreshed.optionRevision)] });
  assert.equal(detached.response.status, 409);
  [result] = await db.execute("INSERT INTO staff (staff_code,name,role,is_active,pos_enabled) VALUES (?,?,'STAFF',1,1)", [tag,tag]); staffId = Number(result.insertId);
  const trust = randomBytes(32).toString("base64url"), token = randomBytes(32).toString("base64url");
  const hash = value => createHash("sha256").update(value).digest("hex");
  [result] = await db.execute("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('POS',?,?)", [hash(trust),staffId]); trustId = Number(result.insertId);
  [result] = await db.execute("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'POS','ACTIVE')", [staffId,trustId,hash(token)]); staffSessionId = Number(result.insertId);
  [result] = await db.execute("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,4,1)", [tag]); tableId = Number(result.insertId);
  [result] = await db.execute("INSERT INTO table_sessions (table_id,status,session_kind,person_count,opened_by_staff_id) VALUES (?,'OPEN','DINE_IN',2,?)", [tableId,staffId]); sessionId = Number(result.insertId);
  await db.execute("UPDATE qr_wait_orders SET status='ASSIGNED',assigned_session_id=?,assigned_by_staff_id=? WHERE wait_order_id=? AND visitor_id=?", [sessionId,staffId,waitId,visitorId]);
  const staffCookie = `tdk_pos_session=${token}; tdk_pos_trust_${trustId}=${trust}`;
  const confirmed = await call(`/api/pos/qr-wait-orders/${waitId}/confirm`, { version: get.json.order.version + 4 }, staffCookie);
  if (confirmed.response.status === 428 && confirmed.json.openingRequired) {
    console.log("TDK_POS_TEST HTTP: stale revision rejected, snapshot redacted and quantity after unlink preserved: PASS; POS confirmation BLOCKED by required opening cash");
  } else {
    assert.equal(confirmed.response.status, 200, JSON.stringify(confirmed.json)); acceptedOrderId = confirmed.json.orderId;
    const [[stored]] = await db.execute("SELECT io.option_name,io.option_snapshot_json FROM order_item_options io JOIN order_items oi ON oi.order_item_id=io.order_item_id WHERE oi.order_id=?", [acceptedOrderId]);
    assert.equal(stored.option_name, "기존"); assert.equal(JSON.parse(stored.option_snapshot_json).kitchenDescription, "변경된 지시");
    console.log("TDK_POS_TEST HTTP: stale revision rejected, snapshot redacted, quantity after unlink and POS approval preserve kitchen instructions: PASS");
  }
} finally {
  if (waitId && !acceptedOrderId) {
    const [[row]] = await db.execute("SELECT accepted_order_id AS id FROM qr_wait_orders WHERE wait_order_id=? AND visitor_id=?", [waitId,visitorId]);
    if (row?.id) acceptedOrderId = Number(row.id);
  }
  if (visitorId) await db.execute("DELETE FROM qr_visit_events WHERE visitor_id=?", [visitorId]);
  if (waitId) await db.execute("DELETE FROM qr_wait_orders WHERE wait_order_id=? AND visitor_id=?", [waitId,visitorId]);
  if (visitorId) await db.execute("DELETE FROM qr_visit_sessions WHERE visitor_id=?", [visitorId]);
  if (acceptedOrderId) {
    await db.execute("DELETE FROM promotion_events WHERE order_id=?", [acceptedOrderId]);
    await db.execute("DELETE FROM order_item_options WHERE order_item_id IN (SELECT order_item_id FROM order_items WHERE order_id=?)", [acceptedOrderId]);
    await db.execute("DELETE FROM order_items WHERE order_id=?", [acceptedOrderId]);
    await db.execute("DELETE FROM orders WHERE order_id=? AND session_id=?", [acceptedOrderId,sessionId]);
  }
  if (sessionId && tableId) await db.execute("DELETE FROM table_sessions WHERE session_id=? AND table_id=?", [sessionId,tableId]);
  if (tableId) await db.execute("DELETE FROM dining_tables WHERE table_id=? AND table_no=?", [tableId,tag]);
  if (staffSessionId && staffId) await db.execute("DELETE FROM staff_sessions WHERE staff_session_id=? AND staff_id=?", [staffSessionId,staffId]);
  if (trustId) await db.execute("DELETE FROM program_trust_tokens WHERE token_id=? AND enrolled_by_staff_id=?", [trustId,staffId]);
  if (staffId) await db.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staffId,tag]);
  if (menuId && groupId) await db.execute("DELETE FROM menu_modifier_groups WHERE menu_id=? AND modifier_group_id=?", [menuId,groupId]);
  if (emptyMenuId && groupId) await db.execute("DELETE FROM menu_modifier_groups WHERE menu_id=? AND modifier_group_id=?", [emptyMenuId,groupId]);
  if (optionId && groupId) await db.execute("DELETE FROM modifier_options WHERE modifier_option_id=? AND modifier_group_id=?", [optionId,groupId]);
  if (option2Id && groupId) await db.execute("DELETE FROM modifier_options WHERE modifier_option_id=? AND modifier_group_id=?", [option2Id,groupId]);
  if (groupId) await db.execute("DELETE FROM modifier_groups WHERE modifier_group_id=? AND pos_name=?", [groupId,tag]);
  if (menuId) await db.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?", [menuId,tag]);
  if (emptyMenuId) await db.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?", [emptyMenuId,`${tag}E`]);
  if (categoryId) await db.execute("DELETE FROM menu_categories WHERE category_id=? AND pos_name=?", [categoryId,tag]);
  const [[remaining]] = await db.execute("SELECT COUNT(*) AS n FROM menus WHERE menu_code=?", [tag]);
  assert.equal(Number(remaining.n), 0);
  const [[residual]] = await db.execute(`SELECT
    (SELECT COUNT(*) FROM staff WHERE staff_code=?) AS staffCount,
    (SELECT COUNT(*) FROM modifier_groups WHERE pos_name=?) AS groupCount,
    (SELECT COUNT(*) FROM menu_categories WHERE pos_name=?) AS categoryCount,
    (SELECT COUNT(*) FROM audit_logs WHERE description LIKE ?) AS auditCount,
    (SELECT COUNT(*) FROM qr_visit_events WHERE visitor_id=?) AS eventCount,
    (SELECT COUNT(*) FROM qr_wait_orders WHERE wait_order_id=?) AS waitCount`, [tag,tag,tag,`%${tag}%`,visitorId ?? 0,waitId ?? 0]);
  assert.ok(Object.values(residual).every(value => Number(value) === 0), "synthetic fixture or audit data remains");
  await db.end();
}
