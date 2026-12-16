import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});
const mode=process.argv[2];assert.ok(mode==="--preflight" || mode==="--apply");
const c=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS",connectTimeout:5000});
try{
  const [[identity]]=await c.query("SELECT DATABASE() name,VERSION() version,@@hostname hostname");assert.equal(identity.name,"TDK_POS");assert.match(identity.version,/MariaDB/i);
  const [table]=await c.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='ai_knowledge_categories'");assert.equal(table.length,0,"category table already exists");
  const [invalid]=await c.query("SELECT category FROM ai_knowledge_entries GROUP BY category HAVING COUNT(DISTINCT BINARY category)>1 OR TRIM(category)='' OR category<>TRIM(category)");assert.equal(invalid.length,0,"legacy category names require manual review");
  const [before]=await c.query("SELECT * FROM ai_knowledge_entries");const hash=rows=>createHash("sha256").update(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort())).digest("hex");const beforeHash=hash(before);
  if(mode==="--preflight"){console.log(JSON.stringify({mode:"READ_ONLY",database:identity.name,version:identity.version,hostname:identity.hostname,existingEntries:before.length,categoryCollisions:0,tableAbsent:true}));}
  else {
    await c.query("SET SESSION lock_wait_timeout=5");
    const sql=(await readFile(new URL("../db-migrations/20261215_ai_knowledge_categories_PRODUCTION.sql",import.meta.url),"utf8")).replace(/^--.*$/gm,"");
    for(const statement of sql.split(";").map(s=>s.trim()).filter(Boolean))await c.query(statement);
    const [after]=await c.query("SELECT * FROM ai_knowledge_entries");assert.equal(hash(after),beforeHash,"existing entries changed during migration; do not restore automatically");
    const [[missing]]=await c.query("SELECT COUNT(*) n FROM ai_knowledge_entries e LEFT JOIN ai_knowledge_categories c ON c.name=e.category WHERE c.category_id IS NULL");assert.equal(Number(missing.n),0);
    console.log(JSON.stringify({mode:"APPLIED",database:identity.name,version:identity.version,existingEntries:before.length,entryHash:"MATCH",missingCategories:0}));
  }
}finally{await c.end();}
