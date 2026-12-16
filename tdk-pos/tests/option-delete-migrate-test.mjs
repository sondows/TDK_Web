import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({path:".env.local",quiet:true});
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const connection=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",connectTimeout:5000});
try {
  const [[identity]]=await connection.query("SELECT DATABASE() AS name,VERSION() AS version"); assert.equal(identity.name,"TDK_POS_TEST"); assert.match(identity.version,/MariaDB/i);
  const [[table]]=await connection.query("SELECT ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='modifier_groups'"); assert.equal(table.engine,"InnoDB");
  const [columns]=await connection.query("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='modifier_groups' ORDER BY ORDINAL_POSITION");
  const existing=columns.find(column=>column.COLUMN_NAME==="deleted_at"); if(existing) {assert.equal(existing.COLUMN_TYPE,"datetime");assert.equal(existing.IS_NULLABLE,"YES");}
  const names=columns.filter(column=>column.COLUMN_NAME!=="deleted_at").map(column=>`\`${column.COLUMN_NAME}\``).join(",");
  const query=`SELECT ${names} FROM modifier_groups`;
  const digest=rows=>createHash("sha256").update(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort())).digest("hex");
  const [before]=await connection.query(query); await connection.query("SET SESSION lock_wait_timeout=5");
  if(!existing) await connection.query("ALTER TABLE modifier_groups ADD COLUMN deleted_at DATETIME NULL, ALGORITHM=INSTANT, LOCK=NONE");
  const [after]=await connection.query(query); assert.equal(after.length,before.length); assert.equal(digest(after),digest(before));
  const [[column]]=await connection.query("SELECT COLUMN_TYPE AS type,IS_NULLABLE AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='modifier_groups' AND COLUMN_NAME='deleted_at'");
  assert.equal(column.type,"datetime"); assert.equal(column.nullable,"YES");
  if(!existing) {const [[row]]=await connection.query("SELECT COUNT(*) AS n FROM modifier_groups WHERE deleted_at IS NOT NULL");assert.equal(Number(row.n),0);}
  console.log(JSON.stringify({database:identity.name,already:!!existing,existingRows:before.length,protectedData:"MATCH"}));
} finally {await connection.end();}
