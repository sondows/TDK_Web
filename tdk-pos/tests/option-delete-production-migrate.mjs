import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});
const config={host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,connectTimeout:5000};
const test=await mysql.createConnection({...config,database:"TDK_POS_TEST"});
const prod=await mysql.createConnection({...config,database:"TDK_POS"});
const columns=async c=>(await c.query("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,COLUMN_KEY,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='modifier_groups' ORDER BY ORDINAL_POSITION"))[0];
const digest=rows=>createHash("sha256").update(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort())).digest("hex");
try {
 const [[ti]]=await test.query("SELECT DATABASE() AS name,@@hostname AS host,@@server_id AS server_id,VERSION() AS version");
 const [[pi]]=await prod.query("SELECT DATABASE() AS name,@@hostname AS host,@@server_id AS server_id,VERSION() AS version");
 assert.equal(ti.name,"TDK_POS_TEST"); assert.equal(pi.name,"TDK_POS"); assert.equal(ti.host,pi.host); assert.equal(ti.server_id,pi.server_id); assert.equal(ti.version,pi.version); assert.match(pi.version,/MariaDB/i);
 for(const c of [test,prod]) {const [[t]]=await c.query("SELECT ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='modifier_groups'");assert.equal(t.engine,"InnoDB");}
 const tc=await columns(test),pc=await columns(prod), expected=tc.find(c=>c.COLUMN_NAME==="deleted_at"),existing=pc.find(c=>c.COLUMN_NAME==="deleted_at");
 assert.ok(expected); assert.equal(expected.COLUMN_TYPE,"datetime");assert.equal(expected.IS_NULLABLE,"YES");assert.equal(expected.COLUMN_DEFAULT,"NULL");
 assert.deepEqual(pc.filter(c=>c.COLUMN_NAME!=="deleted_at"),tc.filter(c=>c.COLUMN_NAME!=="deleted_at"),"Existing column definitions differ");
 if(existing) assert.deepEqual(existing,expected);
 const oldNames=pc.filter(c=>c.COLUMN_NAME!=="deleted_at").map(c=>`\`${c.COLUMN_NAME}\``).join(","); const query=`SELECT ${oldNames} FROM modifier_groups`;
 const [before]=await prod.query(query),hash=digest(before);
 if(process.argv.includes("--apply")) {
  await prod.query("SET SESSION lock_wait_timeout=5");
  if(!existing) await prod.query("ALTER TABLE modifier_groups ADD COLUMN deleted_at DATETIME NULL, ALGORITHM=INSTANT, LOCK=NONE");
  assert.deepEqual(await columns(prod),tc); const [after]=await prod.query(query);assert.equal(after.length,before.length);assert.equal(digest(after),hash);
  if(!existing){const [[row]]=await prod.query("SELECT COUNT(*) AS n FROM modifier_groups WHERE deleted_at IS NOT NULL");assert.equal(Number(row.n),0);}
 }
 console.log(JSON.stringify({mode:process.argv.includes("--apply")?"APPLIED":"PREFLIGHT",databases:[ti.name,pi.name],version:pi.version,engine:"InnoDB",already:!!existing,rows:before.length,protectedData:process.argv.includes("--apply")?"MATCH":"BASELINED"}));
} finally {await Promise.all([test.end(),prod.end()]);}
