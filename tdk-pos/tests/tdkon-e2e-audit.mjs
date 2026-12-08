import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
dotenv.config({path:'.env.local',quiet:true});
assert.equal(process.env.DB_NAME,'TDK_POS_TEST');
const probe=await fetch('http://localhost:3000/api/db-test').then(r=>r.json());
assert.equal(probe.result[0].database_name,'TDK_POS_TEST');
const db=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:'TDK_POS_TEST'});
try {
  assert.equal((await db.query('SELECT DATABASE() AS db'))[0][0].db,'TDK_POS_TEST');
  const snapshot={};
  for(const table of ['orders','order_items','order_item_options','order_item_cancellations','kds_tasks','table_sessions','dining_tables','menus','menu_components','modifier_groups','modifier_options','menu_modifier_groups','promotion_events','payments','checkouts']) {
    const cols=(await db.query(`SHOW COLUMNS FROM ${table}`))[0];
    const keys=cols.filter(c=>c.Key==='PRI').map(c=>c.Field);
    const rows=(await db.query(`SELECT * FROM ${table} ORDER BY ${keys.map(k=>'`'+k+'`').join(',')}`))[0];
    snapshot[table]={count:rows.length,sha256:createHash('sha256').update(JSON.stringify(rows)).digest('hex')};
  }
  snapshot.settings=(await db.query('SELECT setting_key,setting_value FROM system_settings ORDER BY setting_key'))[0];
  const file='.codex-backups/tdkon-e2e-baseline.json';
  if(process.argv.includes('--before')) await writeFile(file,JSON.stringify(snapshot,null,2));
  else { const original=JSON.parse(await readFile(file,'utf8')); const differences=Object.keys(snapshot).filter(key=>JSON.stringify(snapshot[key])!==JSON.stringify(original[key])); assert.equal(differences.length,0,'Baseline differs in: '+differences.join(', ')); console.log('PASS baseline: orders/items/options/cancellations/tasks/sessions/tables/menus/components/modifiers/promotions/payments/checkouts/settings unchanged'); }
  const menus=(await db.query("SELECT menu_id,pos_name,kds_kind,kds_simple_cook,kds_post_cook_timer,kds_completion_timer FROM menus WHERE is_active=1 AND kds_visible=1 ORDER BY menu_id LIMIT 30"))[0];
  const active=(await db.query("SELECT s.status AS visitStatus,t.status,COUNT(*) AS n FROM kds_tasks t JOIN orders o ON o.order_id=t.order_id JOIN table_sessions s ON s.session_id=o.session_id WHERE t.status IN ('WAITING','COOKING') GROUP BY s.status,t.status"))[0];
  console.log(JSON.stringify({database:'TDK_POS_TEST',counts:Object.fromEntries(Object.entries(snapshot).filter(([k])=>k!=='settings').map(([k,v])=>[k,v.count])),menus,active}));
} finally {await db.end();}
