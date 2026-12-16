import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import dotenv from "dotenv";
import { sql } from "drizzle-orm";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const { db, pool } = await import("../src/db/index.ts");
const { buildWaitOrderSnapshots, insertWaitOrderAsPosOrder } = await import("../src/lib/qr-wait-pos-order.ts");
const { captureQrOrderOptions, QrOptionChanged } = await import("../src/lib/qr-order-option-capture.ts");
const { qrOptionRevisions } = await import("../src/lib/qr-option-revision.ts");
const { deleteCommonOption } = await import("../src/lib/common-option-management.ts");
const tag = `OPS_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
const rollback = new Error("rollback fixture");
try {
  try {
    await db.transaction(async tx => {
      const [[identity]] = await tx.execute(sql`SELECT DATABASE() AS name`);
      assert.equal(identity.name, "TDK_POS_TEST");
      const [category] = await tx.execute(sql`INSERT INTO menu_categories (pos_name,is_active) VALUES (${tag},1)`);
      const [menu] = await tx.execute(sql`INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (${tag},${tag},${category.insertId},1000,1,1)`);
      const [group] = await tx.execute(sql`INSERT INTO modifier_groups (pos_name,min_select,max_select,is_required,is_active) VALUES (${tag},1,1,1,1)`);
      const [option] = await tx.execute(sql`INSERT INTO modifier_options (modifier_group_id,pos_name,qr_description,kitchen_description,price_delta,is_active) VALUES (${group.insertId},'변경 전','고객 안내','주방 지시',0,1)`);
      await tx.execute(sql`INSERT INTO menu_modifier_groups (menu_id,modifier_group_id,pos_choice_default_option_id) VALUES (${menu.insertId},${group.insertId},${option.insertId})`);
      const emptyOrder = await buildWaitOrderSnapshots(tx, [{ menuId: Number(menu.insertId), qty: 1, optionSnapshotVersion: 1, options: [] }]);
      assert.deepEqual(emptyOrder.snapshots[0].options, []);
      await assert.rejects(buildWaitOrderSnapshots(tx, [{ menuId: Number(menu.insertId), qty: 1, options: [] }]), /메뉴 옵션 구성이 변경/);
      const revision = (await qrOptionRevisions(tx, [Number(menu.insertId)])).get(Number(menu.insertId));
      const input = [{ menuId: Number(menu.insertId), qty: 1, optionRevision: revision, options: [{ modifierOptionId: Number(option.insertId), optionName: "변경 전", qty: 1 }] }];
      const catalog = { categories: [], menus: [{ menuId: Number(menu.insertId), optionRevision: revision, groups: [{ modifierGroupId: Number(group.insertId), name: tag,
        minSelect: 1, maxSelect: 1, isRequired: true, source: "OPTION", options: [{ modifierOptionId: Number(option.insertId), optionName: "변경 전", qrDescription: "고객 안내", priceDelta: "0.00" }] }] }] };
      const lines = [{ line: input[0], optionSnapshots: [{ modifierOptionId: Number(option.insertId), optionName: "변경 전", qty: 1 }] }];
      const captured = await captureQrOrderOptions(tx, lines, catalog);
      const saved = captured.get(`${menu.insertId}:${option.insertId}`);
      assert.equal(saved.qrDescription, "고객 안내");
      assert.equal(saved.kitchenDescription, "주방 지시");
      await tx.execute(sql`UPDATE modifier_options SET pos_name='변경 후' WHERE modifier_option_id=${option.insertId}`);
      await assert.rejects(captureQrOrderOptions(tx, lines, catalog), QrOptionChanged);
      const result = await buildWaitOrderSnapshots(tx, input);
      assert.equal(result.snapshots[0].options[0].optionName, "변경 전");
      await tx.execute(sql`UPDATE modifier_options SET is_active=0 WHERE modifier_option_id=${option.insertId}`);
      await tx.execute(sql`DELETE FROM menu_modifier_groups WHERE menu_id=${menu.insertId} AND modifier_group_id=${group.insertId}`);
      const preserved = await buildWaitOrderSnapshots(tx, [{ ...input[0], options: [{ ...input[0].options[0], snapshot: saved }] }]);
      assert.equal(preserved.snapshots[0].options[0].optionName, "변경 전");
      assert.equal(preserved.snapshots[0].options[0].optionSnapshot.kitchenDescription, "주방 지시");
      const quantityChanged = await buildWaitOrderSnapshots(tx, [{ ...input[0], qty: 3, options: [{ ...input[0].options[0], unitPrice: "0.00", snapshot: saved }] }]);
      assert.equal(quantityChanged.total, "3000.00");
      assert.deepEqual(quantityChanged.snapshots[0].options[0].optionSnapshot, saved);
      await assert.rejects(buildWaitOrderSnapshots(tx, [{ ...input[0], options: [{ ...input[0].options[0], unitPrice: "99.00", snapshot: saved }] }]), /저장된 주문 옵션/);
      await assert.rejects(buildWaitOrderSnapshots(tx, input), /메뉴 옵션 구성이 변경/);
      const [staff] = await tx.execute(sql`INSERT INTO staff (staff_code,name,role,is_active) VALUES (${tag},${tag},'STAFF',0)`);
      const [table] = await tx.execute(sql`INSERT INTO dining_tables (table_no,capacity,is_active) VALUES (${tag},4,1)`);
      const [session] = await tx.execute(sql`INSERT INTO table_sessions (table_id,status,person_count) VALUES (${table.insertId},'OPEN',2)`);
      const orderId = await insertWaitOrderAsPosOrder(tx, Number(session.insertId), Number(staff.insertId), preserved.snapshots, preserved.total);
      const [[stored]] = await tx.execute(sql`SELECT oio.option_name AS name,oio.option_snapshot_json AS snapshot FROM order_item_options oio JOIN order_items oi ON oi.order_item_id=oio.order_item_id WHERE oi.order_id=${orderId}`);
      assert.equal(stored.name, "변경 전");
      assert.equal(JSON.parse(stored.snapshot).kitchenDescription, "주방 지시");
      const kdsQuery = () => tx.execute(sql`SELECT oio.modifier_option_id AS optionId,oio.option_name AS optionName,oio.qty,mg.pos_name AS groupName,oio.option_snapshot_json AS optionSnapshotJson
        FROM order_item_options oio JOIN order_items oi ON oi.order_item_id=oio.order_item_id
        LEFT JOIN modifier_options mo ON mo.modifier_option_id=oio.modifier_option_id
        LEFT JOIN modifier_groups mg ON mg.modifier_group_id=mo.modifier_group_id WHERE oi.order_id=${orderId}`);
      const [beforeDelete] = await kdsQuery();
      await deleteCommonOption(tx, Number(group.insertId));
      const [afterDelete] = await kdsQuery();
      assert.deepEqual(afterDelete, beforeDelete);
      assert.equal(JSON.parse(afterDelete[0].optionSnapshotJson).kitchenDescription, "주방 지시");
      const afterDeletionWait = await buildWaitOrderSnapshots(tx, [{ ...input[0], options: [{ ...input[0].options[0], snapshot: saved }] }]);
      assert.deepEqual(afterDeletionWait.snapshots[0].options[0].optionSnapshot, saved);
      throw rollback;
    }, { isolationLevel: "read committed" });
    assert.fail("fixture must roll back");
  } catch (error) {
    if (error !== rollback) throw error;
  }
  const [[remaining]] = await pool.query("SELECT COUNT(*) AS count FROM menus WHERE menu_code=?", [tag]);
  assert.equal(Number(remaining.count), 0);
  console.log("TDK_POS_TEST option-name snapshot and rollback: PASS");
} finally {
  await pool.end();
}
