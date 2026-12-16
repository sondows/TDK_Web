import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const c=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",connectTimeout:5000});
try {
  const [[identity]]=await c.query("SELECT DATABASE() name,VERSION() version");assert.equal(identity.name,"TDK_POS_TEST");
  const [existing]=await c.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='ai_knowledge_categories'");assert.equal(existing.length,0,"category table already exists");
  const [invalid]=await c.query("SELECT category FROM ai_knowledge_entries GROUP BY category HAVING COUNT(DISTINCT BINARY category)>1 OR TRIM(category)='' OR category<>TRIM(category)");assert.equal(invalid.length,0,"legacy categories require manual review");
  const [before]=await c.query("SELECT * FROM ai_knowledge_entries");const hash=rows=>createHash("sha256").update(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort())).digest("hex");
  await c.query("SET SESSION lock_wait_timeout=5");
  const sql=(await readFile(new URL("../db-migrations/20261215_ai_knowledge_categories_TEST.sql",import.meta.url),"utf8")).replace(/^--.*$/gm,"");
  for(const statement of sql.split(";").map(s=>s.trim()).filter(Boolean))await c.query(statement);
  const [after]=await c.query("SELECT * FROM ai_knowledge_entries");assert.equal(hash(after),hash(before));
  const [[missing]]=await c.query("SELECT COUNT(*) n FROM ai_knowledge_entries e LEFT JOIN ai_knowledge_categories c ON c.name=e.category WHERE c.category_id IS NULL");assert.equal(Number(missing.n),0);
  console.log(JSON.stringify({database:identity.name,version:identity.version,existingEntries:before.length,dataHash:"MATCH",missingCategories:0}));
}finally{await c.end();}
