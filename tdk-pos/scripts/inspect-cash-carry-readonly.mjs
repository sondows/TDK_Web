import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
dotenv.config({path:'.env.local',quiet:true});
if(process.env.DB_NAME!=='TDK_POS_TEST')throw Error('Wrong configured database');
const db=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:'TDK_POS_TEST',dateStrings:true});
try {
 const [[actual]]=await db.query('SELECT DATABASE() db');if(actual.db!=='TDK_POS_TEST')throw Error('Wrong database');console.log('database',actual.db);
 const [openings]=await db.query("SELECT DATE_FORMAT(business_date,'%Y-%m-%d') date,total_amount FROM cash_opening_funds WHERE business_date >= '2026-01-01' ORDER BY business_date");
 const [closings]=await db.query("SELECT DATE_FORMAT(sales_date,'%Y-%m-%d') date,revision,snapshot FROM daily_closing_snapshots ORDER BY sales_date,revision");
 const latest=new Map();for(const row of closings){try{const s=JSON.parse(row.snapshot);latest.set(row.date,{date:row.date,revision:row.revision,opening:s.openingCash,expected:s.expectedCash,actual:s.actualCash});}catch{latest.set(row.date,{date:row.date,invalid:true});}}
 console.log('openings',JSON.stringify(openings));console.log('closings',JSON.stringify([...latest.values()]));
}finally{await db.end();}
