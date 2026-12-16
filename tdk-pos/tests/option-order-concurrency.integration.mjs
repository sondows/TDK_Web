import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const options = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 };
const fixture = await mysql.createConnection(options);
const writer = await mysql.createConnection(options);
const { db, pool } = await import("../src/db/index.ts");
const { qrOptionRevisions } = await import("../src/lib/qr-option-revision.ts");
const { captureQrOrderOptions, QrOptionChanged } = await import("../src/lib/qr-order-option-capture.ts");
const tag = `OPC_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
let categoryId, menuId, groupId, optionId, option2Id, pendingUpdate;
try {
  const [[identity]] = await fixture.query("SELECT DATABASE() AS name");
  assert.equal(identity.name, "TDK_POS_TEST");
  let result;
  [result] = await fixture.execute("INSERT INTO menu_categories (pos_name,is_active) VALUES (?,1)", [tag]); categoryId = Number(result.insertId);
  [result] = await fixture.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,1000,1,1)", [tag,tag,categoryId]); menuId = Number(result.insertId);
  [result] = await fixture.execute("INSERT INTO modifier_groups (pos_name,min_select,max_select,is_required,is_active) VALUES (?,1,1,1,1)", [tag]); groupId = Number(result.insertId);
  [result] = await fixture.execute("INSERT INTO modifier_options (modifier_group_id,pos_name,qr_description,kitchen_description,price_delta,is_active) VALUES (?,'기존','안내','기존 주방',0,1)", [groupId]); optionId = Number(result.insertId);
  await fixture.execute("INSERT INTO menu_modifier_groups (menu_id,modifier_group_id,pos_choice_default_option_id) VALUES (?,?,?)", [menuId,groupId,optionId]);
  const revision = (await qrOptionRevisions(db, [menuId])).get(menuId);
  const catalog = { categories: [], menus: [{ menuId, optionRevision: revision, groups: [{ modifierGroupId: groupId, name: tag,
    minSelect: 1, maxSelect: 1, isRequired: true, source: "OPTION", options: [{ modifierOptionId: optionId, optionName: "기존", qrDescription: "안내", priceDelta: "0.00" }] }] }] };
  const lines = [{ line: { menuId, optionRevision: revision, qty: 1, options: [{ modifierOptionId: optionId, qty: 1 }] },
    optionSnapshots: [{ modifierOptionId: optionId, optionName: "기존", qty: 1 }] }];
  let finished = false;
  await db.transaction(async tx => {
    const captured = await captureQrOrderOptions(tx, lines, catalog);
    assert.equal(captured.get(`${menuId}:${optionId}`).kitchenDescription, "기존 주방");
    pendingUpdate = writer.execute("UPDATE modifier_options SET pos_name='변경',kitchen_description='새 주방' WHERE modifier_option_id=?", [optionId]).then(() => { finished = true; });
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(finished, false, "writer must wait for the order snapshot lock");
  });
  await pendingUpdate;
  assert.equal(finished, true);
  await assert.rejects(db.transaction(tx => captureQrOrderOptions(tx, lines, catalog)), QrOptionChanged);
  const nextRevision = (await qrOptionRevisions(db, [menuId])).get(menuId);
  const updatedLines = [{ ...lines[0], line: { ...lines[0].line, optionRevision: nextRevision },
    optionSnapshots: [{ modifierOptionId: optionId, optionName: "변경", qty: 1 }] }];
  const updatedCatalog = { ...catalog, menus: [{ ...catalog.menus[0], optionRevision: nextRevision, groups: [{ ...catalog.menus[0].groups[0],
    options: [{ ...catalog.menus[0].groups[0].options[0], optionName: "변경" }] }] }] };
  finished = false;
  await db.transaction(async tx => {
    const captured = await captureQrOrderOptions(tx, updatedLines, updatedCatalog);
    assert.equal(captured.get(`${menuId}:${optionId}`).kitchenDescription, "새 주방");
    pendingUpdate = writer.execute("DELETE FROM menu_modifier_groups WHERE menu_id=? AND modifier_group_id=?", [menuId,groupId]).then(() => { finished = true; });
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(finished, false, "unlink must wait for the order snapshot lock");
  });
  await pendingUpdate;
  await assert.rejects(db.transaction(tx => captureQrOrderOptions(tx, updatedLines, updatedCatalog)), QrOptionChanged);
  assert.notEqual((await qrOptionRevisions(db, [menuId])).get(menuId), nextRevision);
  await fixture.execute("INSERT INTO menu_modifier_groups (menu_id,modifier_group_id,pos_choice_default_option_id) VALUES (?,?,?)", [menuId,groupId,optionId]);
  let previousRevision = (await qrOptionRevisions(db, [menuId])).get(menuId);
  for (const [sql, params] of [
    ["UPDATE modifier_groups SET pos_name='다른 제목' WHERE modifier_group_id=?", [groupId]],
    ["UPDATE modifier_options SET pos_name='다른 선택' WHERE modifier_option_id=?", [optionId]],
    ["UPDATE modifier_options SET qr_description='다른 안내' WHERE modifier_option_id=?", [optionId]],
    ["UPDATE modifier_options SET kitchen_description='다른 조리' WHERE modifier_option_id=?", [optionId]],
    ["UPDATE modifier_options SET price_delta=1 WHERE modifier_option_id=?", [optionId]],
    ["UPDATE modifier_options SET is_active=0 WHERE modifier_option_id=?", [optionId]],
    ["UPDATE menu_modifier_groups SET pos_choice_default_option_id=NULL WHERE menu_id=? AND modifier_group_id=?", [menuId,groupId]],
  ]) {
    await fixture.execute(sql, params);
    const next = (await qrOptionRevisions(db, [menuId])).get(menuId);
    assert.notEqual(next, previousRevision, sql);
    previousRevision = next;
  }
  [result] = await fixture.execute("INSERT INTO modifier_options (modifier_group_id,pos_name,is_active) VALUES (?,'추가 선택',1)", [groupId]); option2Id = Number(result.insertId);
  assert.notEqual((await qrOptionRevisions(db, [menuId])).get(menuId), previousRevision, "adding an option changes revision");
  console.log("TDK_POS_TEST independent connections: writer waits, prior snapshot stays coherent, stale revision rejected: PASS");
} finally {
  if (pendingUpdate) await pendingUpdate.catch(() => {});
  if (menuId && groupId) await fixture.execute("DELETE FROM menu_modifier_groups WHERE menu_id=? AND modifier_group_id=?", [menuId,groupId]);
  if (optionId && groupId) await fixture.execute("DELETE FROM modifier_options WHERE modifier_option_id=? AND modifier_group_id=?", [optionId,groupId]);
  if (option2Id && groupId) await fixture.execute("DELETE FROM modifier_options WHERE modifier_option_id=? AND modifier_group_id=?", [option2Id,groupId]);
  if (groupId) await fixture.execute("DELETE FROM modifier_groups WHERE modifier_group_id=? AND pos_name IN (?, '다른 제목')", [groupId,tag]);
  if (menuId) await fixture.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?", [menuId,tag]);
  if (categoryId) await fixture.execute("DELETE FROM menu_categories WHERE category_id=? AND pos_name=?", [categoryId,tag]);
  const [[remaining]] = await fixture.execute("SELECT COUNT(*) AS n FROM menus WHERE menu_code=?", [tag]);
  assert.equal(Number(remaining.n), 0);
  await Promise.all([fixture.end(), writer.end(), pool.end()]);
}
