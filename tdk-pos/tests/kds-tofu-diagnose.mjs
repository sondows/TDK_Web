import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const base = new URL(process.env.TDK_KDS_TEST_URL ?? "http://localhost:3000");
assert.ok(["localhost", "127.0.0.1"].includes(base.hostname) && base.protocol === "http:" && base.href === base.origin + "/");
const readiness = await fetch(new URL("/api/db-test", base)).then(response => response.json());
assert.equal(readiness.result[0].database_name.toUpperCase(), "TDK_POS_TEST");
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: "TDK_POS_TEST" });
try {
  assert.equal((await db.query("SELECT DATABASE() AS name"))[0][0].name.toUpperCase(), "TDK_POS_TEST");
  const [settings] = await db.execute("SELECT setting_key,setting_value FROM system_settings WHERE setting_key IN (?,?)", ["kds_order_bundle_enabled", "kds_order_bundle_minutes"]);
  const [menus] = await db.execute(`SELECT menu_id,pos_name,kds_kind,kds_group_key,kds_simple_cook,kds_visible,
    (SELECT COUNT(*) FROM menu_components mc WHERE mc.parent_menu_id=menus.menu_id) AS component_count
    FROM menus WHERE pos_name IN (?,?,?) ORDER BY menu_id`, ["꽁치김치찌개", "참치김치찌개", "두부추가 (150g)"]);
  const [orders] = await db.execute(`SELECT dt.table_id,dt.table_no,s.session_id,o.order_id,o.ordered_at,o.accepted_at,
      oi.order_item_id,oi.item_name,oi.qty,m.kds_kind,m.kds_simple_cook,m.kds_group_key
    FROM dining_tables dt JOIN table_sessions s ON s.table_id=dt.table_id
    JOIN orders o ON o.session_id=s.session_id JOIN order_items oi ON oi.order_id=o.order_id
    JOIN menus m ON m.menu_id=oi.menu_id
    WHERE dt.table_no=? AND s.status='OPEN' AND oi.item_name IN (?,?,?)
    ORDER BY o.order_id,oi.order_item_id`, ["10", "꽁치김치찌개", "참치김치찌개", "두부추가 (150g)"]);
  let tasks = [];
  const ids = [...new Set(orders.map(order => Number(order.order_id)))];
  if (ids.length) [tasks] = await db.query("SELECT task_id,order_id,kind,status,compatibility_key,member_items,cooking_started_at_ms,cooking_completed_at_ms,previous_state FROM kds_tasks WHERE order_id IN (?) ORDER BY task_id", [ids]);
  console.log(JSON.stringify({ database: "TDK_POS_TEST", settings, menus, orders, tasks }));
} finally { await db.end(); }
