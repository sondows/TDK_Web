import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});
const config={host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,connectTimeout:5000};
const test=await mysql.createConnection({...config,database:"TDK_POS_TEST"});
const prod=await mysql.createConnection({...config,database:"TDK_POS"});
try{
  const [[t]]=await test.query("SELECT DATABASE() name,@@hostname hostname,VERSION() version");const [[p]]=await prod.query("SELECT DATABASE() name,@@hostname hostname,VERSION() version");
  assert.equal(t.name,"TDK_POS_TEST");assert.equal(p.name,"TDK_POS");assert.equal(t.hostname,p.hostname);assert.match(p.version,/MariaDB/i);
  const columns=async c=>(await c.query("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='menu_localization_sources' ORDER BY ORDINAL_POSITION"))[0];
  const reference=await columns(test),beforeColumns=await columns(prod),field="foreign_korean_short_description";
  assert.deepEqual(reference.find(row=>row.COLUMN_NAME===field),{COLUMN_NAME:field,COLUMN_TYPE:"text",IS_NULLABLE:"YES",COLUMN_DEFAULT:"NULL"});
  assert.deepEqual(beforeColumns.filter(row=>row.COLUMN_NAME!==field),reference.filter(row=>row.COLUMN_NAME!==field));
  const original=beforeColumns.map(col=>`\`${col.COLUMN_NAME}\``).join(",");
  const tables=[`SELECT ${original} FROM menu_localization_sources`,"SELECT * FROM menu_localization_entries","SELECT * FROM qr_menu_descriptions"];
  const digest=rows=>createHash("sha256").update(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort())).digest("hex");
  const before=[];for(const query of tables){const [rows]=await prod.query(query);before.push({count:rows.length,hash:digest(rows)});}
  let status="ALREADY_APPLIED";
  if(!beforeColumns.some(row=>row.COLUMN_NAME===field)){
    await prod.query("SET SESSION lock_wait_timeout=5");
    await prod.query("ALTER TABLE menu_localization_sources ADD COLUMN foreign_korean_short_description TEXT NULL, ALGORITHM=INSTANT, LOCK=NONE");
    status="INSTANT_APPLIED";
  }
  assert.deepEqual(await columns(prod),reference);
  const after=[];for(const query of tables){const [rows]=await prod.query(query);after.push({count:rows.length,hash:digest(rows)});}assert.deepEqual(after,before,"protected data changed; do not restore automatically");
  if(status==="INSTANT_APPLIED"){const [[row]]=await prod.query("SELECT COUNT(*) n FROM menu_localization_sources WHERE foreign_korean_short_description IS NOT NULL");assert.equal(Number(row.n),0);}
  console.log(JSON.stringify({database:p.name,hostname:p.hostname,version:p.version,status,schema:"MATCH_TEST",protectedHash:"MATCH",counts:before.map(row=>row.count)}));
}finally{await prod.end();await test.end();}
