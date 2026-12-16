import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const tag = "OPH_68202c6af5d246ef";
const db = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: "TDK_POS_TEST", connectTimeout: 5000 });
try {
  await db.beginTransaction();
  const [[identity]] = await db.query("SELECT DATABASE() AS name"); assert.equal(identity.name, "TDK_POS_TEST");
  const [[menu]] = await db.execute("SELECT menu_id,category_id FROM menus WHERE menu_id=1803 AND menu_code=? FOR UPDATE", [tag]);
  const [[staff]] = await db.execute("SELECT staff_id FROM staff WHERE staff_id=1078 AND staff_code=? FOR UPDATE", [tag]);
  const [[group]] = await db.execute("SELECT modifier_group_id FROM modifier_groups WHERE pos_name=? FOR UPDATE", [tag]);
  const [[category]] = await db.execute("SELECT category_id FROM menu_categories WHERE pos_name=? FOR UPDATE", [tag]);
  assert.ok(menu && staff && group && category && Number(menu.category_id) === Number(category.category_id));
  const [options] = await db.execute("SELECT modifier_option_id,pos_name FROM modifier_options WHERE modifier_group_id=? FOR UPDATE", [group.modifier_group_id]);
  assert.equal(options.length, 1); assert.equal(options[0].pos_name, "기존");
  const [trusts] = await db.execute("SELECT token_id FROM program_trust_tokens WHERE enrolled_by_staff_id=? FOR UPDATE", [staff.staff_id]);
  assert.equal(trusts.length, 1);
  await db.execute("DELETE FROM program_trust_tokens WHERE token_id=? AND enrolled_by_staff_id=?", [trusts[0].token_id,staff.staff_id]);
  await db.execute("DELETE FROM modifier_options WHERE modifier_option_id=? AND modifier_group_id=?", [options[0].modifier_option_id,group.modifier_group_id]);
  await db.execute("DELETE FROM modifier_groups WHERE modifier_group_id=? AND pos_name=?", [group.modifier_group_id,tag]);
  await db.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?", [menu.menu_id,tag]);
  await db.execute("DELETE FROM menu_categories WHERE category_id=? AND pos_name=?", [category.category_id,tag]);
  await db.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?", [staff.staff_id,tag]);
  await db.commit();
  console.log("TDK_POS_TEST: specifically identified synthetic fixture removed");
} catch (error) { await db.rollback(); throw error; } finally { await db.end(); }
