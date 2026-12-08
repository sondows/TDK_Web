import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import {createHash} from 'node:crypto';
dotenv.config({path:'.env.local',quiet:true});
if(process.env.DB_NAME!=='TDK_POS_TEST')throw Error('Wrong configured database');
const db=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:'TDK_POS_TEST',dateStrings:true});
const rows=async(sql,args=[]) => (await db.query(sql,args))[0];
const ids={menus:[1315,1316,1317],promotions:[201,202],dining_tables:[3965,3966],table_sessions:[4605,4606],staff_sessions:[1674,1675,1676,1677],program_trust_tokens:[1267,1268,1269,1270]};
const exclusions={staff:'staff_id<>544',cash_opening_funds:'cash_opening_fund_id<>50',menus:'menu_id NOT IN (1315,1316,1317)',promotions:'promotion_id NOT IN (201,202)',promotion_versions:'promotion_id NOT IN (201,202)',dining_tables:'table_id NOT IN (3965,3966)',table_sessions:'session_id NOT IN (4605,4606)',staff_sessions:'staff_session_id NOT IN (1674,1675,1676,1677)',program_trust_tokens:'token_id NOT IN (1267,1268,1269,1270)',orders:'1=1',order_items:'1=1',qr_orders:'1=1',payments:'1=1',checkouts:'1=1',promotion_events:'1=1'};
async function snapshot(){const result={};for(const [table,where] of Object.entries(exclusions)){const data=await rows(`SELECT * FROM ${db.escapeId(table)} WHERE ${where}`);const sorted=data.map(r=>JSON.stringify(r)).sort();result[table]={count:sorted.length,hash:createHash('sha256').update(JSON.stringify(sorted)).digest('hex')};}return result;}
async function expect(sql,args,n,label){const result=await rows(sql,args);if(result.length!==n)throw Error(`${label}: expected ${n}, found ${result.length}`);return result;}
try{
 const [actual]=await rows('SELECT DATABASE() db');if(actual.db!=='TDK_POS_TEST')throw Error('Wrong connected database');
 const before=await snapshot();
 await db.beginTransaction();
 try{
  await expect("SELECT staff_id FROM staff WHERE staff_id=544 AND staff_code='ZZP326dfdb4d62' FOR UPDATE",[],1,'staff');
  await expect("SELECT cash_opening_fund_id FROM cash_opening_funds WHERE cash_opening_fund_id=50 AND business_date='0000-00-00' AND created_by_staff_id=544 AND updated_by_staff_id=544 AND total_amount=0 AND other_amount=0 AND count_50000=0 AND count_10000=0 AND count_5000=0 AND count_1000=0 AND count_500=0 AND count_100=0 FOR UPDATE",[],1,'fund');
  await expect("SELECT menu_id FROM menus WHERE (menu_id=1315 AND menu_code='ZZP326dfdb4d62A') OR (menu_id=1316 AND menu_code='ZZP326dfdb4d62B') OR (menu_id=1317 AND menu_code='ZZP326dfdb4d62C') FOR UPDATE",[],3,'menus');
  await expect("SELECT promotion_id FROM promotions WHERE (promotion_id=201 AND menu_id=1315 AND name='ZZP326dfdb4d62 2+1') OR (promotion_id=202 AND menu_id=1317 AND name='ZZP326dfdb4d62 1+1') FOR UPDATE",[],2,'promotions');
  await expect('SELECT promotion_id FROM promotion_versions WHERE promotion_id IN (201,202) AND revision=1 FOR UPDATE',[],2,'versions');
  await expect("SELECT table_id FROM dining_tables WHERE (table_id=3965 AND table_no='ZZP326dfdb4d620') OR (table_id=3966 AND table_no='ZZP326dfdb4d621') FOR UPDATE",[],2,'tables');
  await expect("SELECT session_id FROM table_sessions WHERE ((session_id=4605 AND table_id=3965) OR (session_id=4606 AND table_id=3966)) AND opened_by_staff_id=544 AND status='OPEN' FOR UPDATE",[],2,'visits');
  await expect('SELECT staff_session_id FROM staff_sessions WHERE staff_session_id IN (1674,1675,1676,1677) AND staff_id=544 AND trust_token_id IN (1267,1268,1269,1270) FOR UPDATE',[],4,'staff sessions');
  await expect('SELECT token_id FROM program_trust_tokens WHERE token_id IN (1267,1268,1269,1270) AND enrolled_by_staff_id=544 FOR UPDATE',[],4,'tokens');
  const refs=await rows("SELECT TABLE_NAME,COLUMN_NAME,REFERENCED_TABLE_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IN ('menus','promotions','dining_tables','table_sessions','staff_sessions','program_trust_tokens')");
  const allowed={'promotions.menu_id':2,'promotion_versions.promotion_id':2,'table_sessions.table_id':2};
  for(const ref of refs){const values=ids[ref.REFERENCED_TABLE_NAME];if(!values)continue;const [count]=await rows(`SELECT COUNT(*) n FROM ${db.escapeId(ref.TABLE_NAME)} WHERE ${db.escapeId(ref.COLUMN_NAME)} IN (?)`,[values]);const expected=allowed[`${ref.TABLE_NAME}.${ref.COLUMN_NAME}`]??0;if(count.n!==expected)throw Error(`Unexpected reference ${ref.TABLE_NAME}.${ref.COLUMN_NAME}: ${count.n}`);}
  const operations=[['promotion_versions','promotion_id IN (201,202) AND revision=1',2],['promotions',"(promotion_id=201 AND menu_id=1315 AND name='ZZP326dfdb4d62 2+1') OR (promotion_id=202 AND menu_id=1317 AND name='ZZP326dfdb4d62 1+1')",2],['menus',"(menu_id=1315 AND menu_code='ZZP326dfdb4d62A') OR (menu_id=1316 AND menu_code='ZZP326dfdb4d62B') OR (menu_id=1317 AND menu_code='ZZP326dfdb4d62C')",3],['table_sessions',"session_id IN (4605,4606) AND table_id IN (3965,3966) AND opened_by_staff_id=544",2],['dining_tables',"(table_id=3965 AND table_no='ZZP326dfdb4d620') OR (table_id=3966 AND table_no='ZZP326dfdb4d621')",2],['staff_sessions','staff_session_id IN (1674,1675,1676,1677) AND staff_id=544',4],['program_trust_tokens','token_id IN (1267,1268,1269,1270) AND enrolled_by_staff_id=544',4]];
  for(const [table,where,count] of operations){const result=await rows(`DELETE FROM ${db.escapeId(table)} WHERE ${where}`);if(result.affectedRows!==count)throw Error(`Unexpected delete count ${table}: ${result.affectedRows}`);console.log('deleted',table,result.affectedRows);}
  const during=await snapshot();if(JSON.stringify(before)!==JSON.stringify(during))throw Error('Non-target data changed; rollback');
  await db.commit();
 }catch(error){await db.rollback();throw error;}
 const after=await snapshot();console.log('non_target_comparison',JSON.stringify(Object.fromEntries(Object.keys(before).map(k=>[k,{before:before[k].count,after:after[k].count,identical:JSON.stringify(before[k])===JSON.stringify(after[k])}]))));
 for(const [table,where] of [['staff','staff_id=544'],['cash_opening_funds','cash_opening_fund_id=50'],['menus','menu_id IN (1315,1316,1317)'],['promotions','promotion_id IN (201,202)'],['promotion_versions','promotion_id IN (201,202)'],['dining_tables','table_id IN (3965,3966)'],['table_sessions','session_id IN (4605,4606)'],['staff_sessions','staff_session_id IN (1674,1675,1676,1677)'],['program_trust_tokens','token_id IN (1267,1268,1269,1270)']]){const [count]=await rows(`SELECT COUNT(*) n FROM ${db.escapeId(table)} WHERE ${where}`);console.log('remaining',table,count.n);}
} finally {await db.end();}
