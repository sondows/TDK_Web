import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Run only with the TEST database configuration");
const { pool } = await import("../src/db/index.ts");
const { resetKdsCompletedTask, updateKdsTask } = await import("../src/lib/kds-server.ts");
const connection = await pool.getConnection();
const originalGetConnection = pool.getConnection;
const tag = "KR-" + randomUUID().slice(0, 8);
let tableId;

const query = async (sql, params = []) => (await connection.query(sql, params))[0];
const insert = async (sql, params = []) => (await connection.execute(sql, params))[0].insertId;

try {
  const [database] = await query("SELECT DATABASE() AS name");
  assert.equal(database.name, "TDK_POS_TEST");
  const [engines] = await query(`SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema=DATABASE()
    AND table_name IN ('dining_tables','table_sessions','menus','orders','order_items','order_item_options','kds_tasks','checkouts','checkout_items')
    AND engine='InnoDB'`);
  assert.equal(Number(engines.total), 9, "Every fixture table must support rollback");
  await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
  await connection.beginTransaction();
  try {
    // All fixture writes remain private to this connection. Each server action
    // gets its own savepoint while the outer transaction always rolls back.
    pool.getConnection = async () => ({
      query: async (sql, params) => sql.startsWith("SET TRANSACTION") ? [[]] : connection.query(sql, params),
      execute: connection.execute.bind(connection),
      beginTransaction: () => connection.query("SAVEPOINT kds_reset_action"),
      commit: () => connection.query("RELEASE SAVEPOINT kds_reset_action"),
      rollback: () => connection.query("ROLLBACK TO SAVEPOINT kds_reset_action"),
      release() {},
    });
    tableId = await insert("INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (?,4,1)", [tag]);
    const openVisit = () => insert("INSERT INTO table_sessions (table_id,status,person_count) VALUES (?,'OPEN',2)", [tableId]);
    const sessionId = await openVisit();
    const previousVisitId = await insert("INSERT INTO table_sessions (table_id,status,person_count) VALUES (?,'CLOSED',2)", [tableId]);
    const [category] = await query("SELECT category_id FROM menu_categories WHERE is_active=1 ORDER BY category_id LIMIT 1");
    assert.ok(category);
    const addMenu = (label, kind, timer) => insert(`INSERT INTO menus
      (menu_code,pos_name,category_id,price,is_active,kds_visible,kds_kind,kds_group_key,kds_post_cook_timer)
      VALUES (?,?,?,1000,1,1,?,?,?)`, [tag + label, label, category.category_id, kind, kind === "POT" ? "POT" : null, timer]);
    const potMenu = await addMenu("Pot", "POT", 1);
    const addonMenu = await addMenu("Addon", "ADDON", 0);
    const soloMenu = await addMenu("Solo", "SOLO", 0);
    const addOrder = visit => insert(`INSERT INTO orders (session_id,order_type,status,ordered_at)
      VALUES (?,'POS','ACCEPTED',NOW()-INTERVAL 2 MINUTE)`, [visit]);
    const orderId = await addOrder(sessionId);
    const priorOrder = await addOrder(previousVisitId);
    const completedAt = Date.now() - 30_000;
    const previous = { status: "COOKING", boilTimeMinutes: 7 };
    async function addTask(order, menu, kind, name, offset = 0, history = previous) {
      const itemId = await insert(`INSERT INTO order_items (order_id,menu_id,item_name,qty,unit_price,total_amount)
        VALUES (?,?,?,2,1000,2000)`, [order, menu, name]);
      const changedAtMs = completedAt + offset;
      const taskId = await insert(`INSERT INTO kds_tasks
        (order_id,task_key,member_items,kind,compatibility_key,status,cooking_started_at_ms,cooking_completed_at_ms,
          previous_state,changed_at_ms,post_cook_timer_minutes,post_cook_timer_started_at_ms)
        VALUES (?,?,?,?,?,'DONE',?,?,?,?,?,?)`, [order, tag + name, JSON.stringify([{ itemId, kind }]), kind, kind,
        changedAtMs - 2000, changedAtMs, JSON.stringify(history), changedAtMs, kind === "POT" ? 7 : null,
        kind === "POT" ? changedAtMs : null]);
      return { taskId, changedAtMs, itemId };
    }
    const pot1 = await addTask(orderId, potMenu, "POT", "Pot1");
    const pot2 = await addTask(orderId, potMenu, "POT", "Pot2");
    const linked = await addTask(orderId, addonMenu, "SOLO", "Linked");
    const independent = await addTask(orderId, addonMenu, "SOLO", "OlderAddon", -500, {
      status: "COOKING", completedTaskRequest: { ownerTaskId: 1, requestedAtMs: 1 },
    });
    const otherPot = await addTask(orderId, potMenu, "POT", "OtherPot", 1000);
    const solo = await addTask(orderId, soloMenu, "SOLO", "Solo");
    const olderVisit = await addTask(priorOrder, potMenu, "POT", "OlderVisit");
    const orderSnapshot = () => query("SELECT * FROM orders WHERE order_id IN (?) ORDER BY order_id", [[orderId, priorOrder]]);
    const itemSnapshot = () => query("SELECT * FROM order_items WHERE order_id IN (?) ORDER BY order_item_id", [[orderId, priorOrder]]);
    const taskSnapshot = () => query("SELECT * FROM kds_tasks WHERE order_id IN (?) ORDER BY task_id", [[orderId, priorOrder]]);
    const settingsSnapshot = () => query("SELECT * FROM system_settings WHERE setting_key LIKE 'kds_boil_time_%' ORDER BY setting_key");
    const originalOrders = await orderSnapshot();
    const originalItems = await itemSnapshot();
    const originalTasks = await taskSnapshot();
    const originalSettings = await settingsSnapshot();

    const checkoutId = await insert("INSERT INTO checkouts (status,total_amount,paid_amount) VALUES ('PAID',2000,2000)");
    await insert("INSERT INTO checkout_items (checkout_id,order_item_id,qty) VALUES (?,?,2)", [checkoutId, solo.itemId]);
    await assert.rejects(resetKdsCompletedTask(solo.taskId, sessionId, [solo]), error => error.statusCode === 409);
    await connection.execute("UPDATE checkouts SET status='CANCELLED' WHERE checkout_id=?", [checkoutId]);
    await assert.rejects(resetKdsCompletedTask(olderVisit.taskId, previousVisitId, [olderVisit]), error => error.statusCode === 409);
    await assert.rejects(resetKdsCompletedTask(pot1.taskId, sessionId, [pot1, pot2]), error => error.statusCode === 409);
    assert.deepEqual(await taskSnapshot(), originalTasks);

    const result = await resetKdsCompletedTask(pot1.taskId, sessionId, [pot1, pot2, linked, independent]);
    assert.deepEqual(result.taskIds, [pot1.taskId, pot2.taskId, linked.taskId]);
    assert.deepEqual(result.linkedAddonTaskIds, [linked.taskId]);
    // The older add-on can be displayed under the remaining pot after the
    // first reset. Its separate completion must still be preserved.
    const other = await resetKdsCompletedTask(otherPot.taskId, sessionId, [otherPot, independent]);
    assert.deepEqual(other.taskIds, [otherPot.taskId]);
    for (const row of await taskSnapshot()) {
      const baseline = originalTasks.find(task => task.task_id === row.task_id);
      if (!result.taskIds.includes(row.task_id) && row.task_id !== otherPot.taskId) assert.deepEqual(row, baseline);
      else assert.deepEqual(row, { ...baseline, status: "WAITING",
        changed_at_ms: row.task_id === otherPot.taskId ? other.changedAtMs : result.changedAtMs,
        cooking_group_id: null, cooking_started_at_ms: null, cooking_completed_at_ms: null, previous_state: null,
        post_cook_timer_minutes: null, post_cook_timer_started_at_ms: null, cancel_acknowledged_at_ms: null });
    }
    const restarted = await updateKdsTask(otherPot.taskId, "STATUS", { status: "WAITING", changedAtMs: other.changedAtMs });
    assert.equal(restarted.status, "COOKING");
    await assert.rejects(resetKdsCompletedTask(otherPot.taskId, sessionId, [otherPot]), error => error.statusCode === 409);
    assert.deepEqual(await orderSnapshot(), originalOrders);
    assert.deepEqual(await itemSnapshot(), originalItems);
    assert.deepEqual(await settingsSnapshot(), originalSettings);
    console.log("TDK_POS_TEST: grouped and single reset, linked add-on, restart, paid and closed guards, order and settings snapshots passed");
  } finally {
    await connection.rollback();
  }
  assert.deepEqual(await query("SELECT table_id FROM dining_tables WHERE table_no=?", [tag]), []);
  console.log("TDK_POS_TEST: synthetic fixture rolled back");
} finally {
  pool.getConnection = originalGetConnection;
  connection.release();
  await pool.end();
}
