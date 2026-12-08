import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config({path:'.env.local',quiet:true});
if (process.env.DB_NAME !== 'TDK_POS_TEST') throw Error('Unexpected configured database');
const db=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:'TDK_POS_TEST',dateStrings:true});
try {
 const [[actual]]=await db.query('SELECT DATABASE() db, CURRENT_DATE() today, @@time_zone tz');
 if(actual.db!=='TDK_POS_TEST') throw Error('Unexpected actual database');
 console.log('connection',JSON.stringify(actual));
 const queries={staff:"SELECT staff_id,staff_code,name FROM staff WHERE staff_id=544",fund:"SELECT * FROM cash_opening_funds WHERE cash_opening_fund_id=50",menus:"SELECT menu_id,menu_code FROM menus WHERE menu_id IN (1315,1316,1317)",promotions:"SELECT promotion_id,menu_id,name FROM promotions WHERE promotion_id IN (201,202)",versions:"SELECT promotion_version_id,promotion_id FROM promotion_versions WHERE promotion_id IN (201,202)",tables:"SELECT table_id,table_no FROM dining_tables WHERE table_id IN (3965,3966)",visits:"SELECT session_id,table_id,status,opened_by_staff_id FROM table_sessions WHERE session_id IN (4605,4606)",staff_sessions:"SELECT staff_session_id,staff_id,trust_token_id FROM staff_sessions WHERE staff_session_id IN (1674,1675,1676,1677)",trusts:"SELECT token_id,enrolled_by_staff_id,program FROM program_trust_tokens WHERE token_id IN (1267,1268,1269,1270)",funds:"SELECT cash_opening_fund_id,business_date,created_by_staff_id,updated_by_staff_id,total_amount FROM cash_opening_funds ORDER BY cash_opening_fund_id"};
 queries.versions="SELECT * FROM promotion_versions WHERE promotion_id IN (201,202)";
 for(const [name,sql] of Object.entries(queries)){const [rows]=await db.query(sql);console.log(name,JSON.stringify(rows));}
 const [refs]=await db.query("SELECT TABLE_NAME,COLUMN_NAME,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IN ('staff','menus','promotions','promotion_versions','dining_tables','table_sessions','staff_sessions','program_trust_tokens','cash_opening_funds') ORDER BY REFERENCED_TABLE_NAME,TABLE_NAME,COLUMN_NAME");
 console.log('references',JSON.stringify(refs));
 const ids={staff:[544],menus:[1315,1316,1317],promotions:[201,202],dining_tables:[3965,3966],table_sessions:[4605,4606],staff_sessions:[1674,1675,1676,1677],program_trust_tokens:[1267,1268,1269,1270],cash_opening_funds:[50]};
 for(const ref of refs){const values=ids[ref.REFERENCED_TABLE_NAME];if(!values)continue;const q='SELECT COUNT(*) AS n FROM '+db.escapeId(ref.TABLE_NAME)+' WHERE '+db.escapeId(ref.COLUMN_NAME)+' IN (?)';const [[result]]=await db.query(q,[values]);if(result.n)console.log('refcount',JSON.stringify({...ref,count:result.n}));}
} finally {await db.end();}
