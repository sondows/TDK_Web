// Recovery for this run's exact fixture after a cleanup transaction rolled back.
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
dotenv.config({path:'.env.local',quiet:true});assert.equal(process.env.DB_NAME,'TDK_POS_TEST');
const tableTag=process.argv[2],menuTag=process.argv[3];
assert.match(tableTag??'',/^ZZ(?:E2E[a-f0-9]{8}|KDS[a-f0-9]{10})$/);assert.match(menuTag??'',/^ZZKDS[a-f0-9]{10}$/);
if(tableTag.startsWith('ZZKDS'))assert.equal(tableTag,menuTag);
const c=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:'TDK_POS_TEST'});
const q=async(sql,args=[])=>(await c.execute(sql,args))[0];
try {
  assert.equal((await q('SELECT DATABASE() db'))[0].db,'TDK_POS_TEST');
  const visits=await q('SELECT s.session_id,s.table_id FROM table_sessions s JOIN dining_tables t USING(table_id) WHERE t.table_no LIKE ?',[tableTag+'%']);
  const ownedMenus=await q('SELECT menu_id FROM menus WHERE menu_code LIKE ?',[menuTag+'%']);
  assert.equal(ownedMenus.length,tableTag.startsWith('ZZKDS')?2:7,'the exact synthetic fixture menus must be present');
  const foreign=await q('SELECT i.order_item_id FROM order_items i JOIN orders o USING(order_id) JOIN table_sessions s USING(session_id) JOIN dining_tables t USING(table_id) WHERE i.menu_id IN (SELECT menu_id FROM menus WHERE menu_code LIKE ?) AND t.table_no NOT LIKE ?',[menuTag+'%',tableTag+'%']);
  assert.equal(foreign.length,0,'refuse fixture cleanup if another table uses its menus');
  await c.beginTransaction();
  for(const {session_id:id}of visits){
    const checkouts=await q('SELECT DISTINCT ci.checkout_id FROM checkout_items ci JOIN order_items i USING(order_item_id) JOIN orders o USING(order_id) WHERE o.session_id=?',[id]);
    for(const {checkout_id:cid}of checkouts){
      await q('DELETE FROM payment_other_details WHERE payment_id IN(SELECT payment_id FROM payments WHERE checkout_id=?)',[cid]);
      await q('DELETE FROM payment_session_allocations WHERE payment_id IN(SELECT payment_id FROM payments WHERE checkout_id=?)',[cid]);
      await q('DELETE FROM payments WHERE checkout_id=?',[cid]);await q('DELETE FROM checkout_items WHERE checkout_id=?',[cid]);await q('DELETE FROM checkout_discounts WHERE checkout_id=?',[cid]);await q('DELETE FROM checkouts WHERE checkout_id=?',[cid]);
    }
    for(const table of ['order_item_options','order_item_cancellations'])await q(`DELETE FROM ${table} WHERE order_item_id IN(SELECT order_item_id FROM order_items WHERE order_id IN(SELECT order_id FROM orders WHERE session_id=?))`,[id]);
    await q('DELETE FROM promotion_events WHERE session_id=?',[id]);await q('DELETE FROM kds_tasks WHERE order_id IN(SELECT order_id FROM orders WHERE session_id=?)',[id]);
    await q('DELETE FROM order_items WHERE parent_order_item_id IS NOT NULL AND order_id IN(SELECT order_id FROM orders WHERE session_id=?)',[id]);
    await q('DELETE FROM order_items WHERE order_id IN(SELECT order_id FROM orders WHERE session_id=?)',[id]);await q('DELETE FROM orders WHERE session_id=?',[id]);
    await q('DELETE FROM kds_table_order WHERE session_id=?',[id]);await q('DELETE FROM table_sessions WHERE session_id=?',[id]);
  }
  await q('DELETE FROM dining_tables WHERE table_no LIKE ?',[tableTag+'%']);
  const groups=await q('SELECT modifier_group_id FROM modifier_groups WHERE pos_name LIKE ?',[tableTag+'%']);
  for(const {modifier_group_id:id}of groups){await q('DELETE FROM menu_modifier_groups WHERE modifier_group_id=?',[id]);await q('DELETE FROM modifier_options WHERE modifier_group_id=?',[id]);await q('DELETE FROM modifier_groups WHERE modifier_group_id=?',[id]);}
  await q('DELETE FROM menu_components WHERE parent_menu_id IN(SELECT menu_id FROM menus WHERE menu_code LIKE ?)',[menuTag+'%']);
  await q('DELETE FROM menus WHERE menu_code LIKE ?',[menuTag+'%']);
  const staff=(await q('SELECT staff_id FROM staff WHERE staff_code=?',[menuTag]))[0];
  if(staff){
    await q('DELETE FROM staff_sessions WHERE staff_id=?',[staff.staff_id]);await q('DELETE FROM program_trust_tokens WHERE enrolled_by_staff_id=?',[staff.staff_id]);
    await q('DELETE FROM audit_logs WHERE staff_id=?',[staff.staff_id]);
    await q('DELETE FROM staff WHERE staff_id=? AND staff_code=?',[staff.staff_id,menuTag]);
  }
  await c.commit();console.log('PASS exact fixture recovery',JSON.stringify({tableTag,menuTag,visits:visits.length,menus:ownedMenus.length}));
}catch(error){await c.rollback();throw error;}finally{await c.end();}
