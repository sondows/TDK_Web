import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});
const c=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",connectTimeout:5000});
try{
  const [[identity]]=await c.query("SELECT DATABASE() name");assert.equal(identity.name,"TDK_POS_TEST");
  const [rows]=await c.query("SELECT TABLE_SCHEMA,COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,COLUMN_KEY,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA IN ('TDK_POS_TEST','TDK_POS') AND TABLE_NAME='ai_knowledge_categories' ORDER BY TABLE_SCHEMA,ORDINAL_POSITION");
  const columns=name=>rows.filter(row=>row.TABLE_SCHEMA===name).map(row=>[row.COLUMN_NAME,row.COLUMN_TYPE,row.IS_NULLABLE,row.COLUMN_DEFAULT,row.EXTRA,row.COLUMN_KEY,row.COLLATION_NAME]);
  assert.equal(columns("TDK_POS_TEST").length,4);assert.deepEqual(columns("TDK_POS_TEST"),columns("TDK_POS"));
  const [indexes]=await c.query("SELECT TABLE_SCHEMA,INDEX_NAME,NON_UNIQUE,COLUMN_NAME,SEQ_IN_INDEX FROM information_schema.STATISTICS WHERE TABLE_SCHEMA IN ('TDK_POS_TEST','TDK_POS') AND TABLE_NAME='ai_knowledge_categories' ORDER BY TABLE_SCHEMA,INDEX_NAME,SEQ_IN_INDEX");
  const keys=name=>indexes.filter(row=>row.TABLE_SCHEMA===name).map(row=>[row.INDEX_NAME,row.NON_UNIQUE,row.COLUMN_NAME,row.SEQ_IN_INDEX]);assert.deepEqual(keys("TDK_POS_TEST"),keys("TDK_POS"));
  console.log(JSON.stringify({databases:["TDK_POS_TEST","TDK_POS"],columns:"MATCH",indexes:"MATCH"}));
}finally{await c.end();}
