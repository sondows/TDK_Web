import assert from "node:assert/strict";
import { createHash,randomBytes } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const c=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",connectTimeout:5000});
const token=`BOARD_${randomBytes(8).toString("hex")}`;let staffId,categoryId,entryId,pool;
const tables=["ai_knowledge_entries","ai_knowledge_categories","ai_knowledge_localization_sources","ai_knowledge_localization_entries","audit_logs","staff"];
async function snapshot(){const result={};for(const table of tables){const [rows]=await c.query(`SELECT * FROM \`${table}\``);result[table]={count:rows.length,hash:createHash("sha256").update(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort())).digest("hex")};}return result;}
const before=await snapshot();
try {
  const [[identity]]=await c.query("SELECT DATABASE() name");assert.equal(identity.name,"TDK_POS_TEST");
  const [staff]=await c.execute("INSERT INTO staff (staff_code,name,role,is_active) VALUES (?,?,'STAFF',0)",[token,token]);staffId=Number(staff.insertId);
  const service=await import("../src/lib/ai-knowledge-board.ts");({pool}=await import("../src/db/index.ts"));
  const category=await service.saveBoardCategory({name:token,sortOrder:5},null,null,staffId);categoryId=category.categoryId;
  await assert.rejects(service.saveBoardCategory({name:token,sortOrder:0},null,null,staffId),/같은 이름/);
  const entry=await service.saveBoardEntry({category:token,title:"질문",content:"답변",enabled:false},null,null,staffId);entryId=entry.entryId;
  const [[existingMenu]]=await c.query("SELECT menu_id FROM menus ORDER BY menu_id LIMIT 1");assert.ok(existingMenu);
  const foodDetails=JSON.stringify({allergyStatus:"CONFIRMED",allergyNotes:"합성 알레르기"});
  const [legacy]=await c.execute("INSERT INTO ai_knowledge_entries (kind,category,menu_id,title,content,food_details,enabled,created_by_staff_id,updated_by_staff_id) VALUES ('FOOD',?,?,?,?,?,1,?,?)",[token,existingMenu.menu_id,"기존 음식","기존 내용",foodDetails,staffId,staffId]);
  const legacyId=Number(legacy.insertId);
  await service.saveBoardEntry({category:token,title:"음식 안내 수정",content:"수정된 내용",enabled:true},legacyId,0,staffId);
  const [[preserved]]=await c.execute("SELECT kind,menu_id,food_details FROM ai_knowledge_entries WHERE entry_id=?",[legacyId]);
  assert.equal(preserved.kind,"FOOD");assert.equal(Number(preserved.menu_id),Number(existingMenu.menu_id));assert.equal(preserved.food_details,foodDetails);
  const [faq]=await c.execute("INSERT INTO ai_knowledge_entries (kind,category,menu_id,title,content,enabled,created_by_staff_id,updated_by_staff_id) VALUES ('FAQ',?,NULL,?,?,1,?,?)",[token,"기존 질문","기존 답변",staffId,staffId]);
  await service.saveBoardEntry({category:token,title:"질문 변경",content:"답변 변경",enabled:true},Number(faq.insertId),0,staffId);
  const [unregistered]=await c.execute("INSERT INTO ai_knowledge_entries (kind,category,menu_id,title,content,enabled,created_by_staff_id,updated_by_staff_id) VALUES ('GUIDE',?,NULL,?,?,1,?,?)",[`${token}_legacy`,"기존 안내","기존 내용",staffId,staffId]);
  await service.saveBoardEntry({category:`${token}_legacy`,title:"기존 안내 수정",content:"기존 내용 유지",enabled:true},Number(unregistered.insertId),0,staffId);
  let result=await service.listKnowledgeBoard(), row=result.entries.find(x=>x.entryId===entryId);
  assert.equal(row.kind,"GUIDE");assert.equal(row.menuId,null);assert.equal(row.enabled,0);
  await service.saveBoardEntry({category:token,title:"질문 수정",content:"답변 수정",enabled:true},entryId,0,staffId);
  const oldService=await import("../src/lib/ai-knowledge.ts");const oldView=await oldService.listKnowledgeForAdmin();assert.ok(oldView.entries.some(item=>item.entryId===entryId&&item.enabled===1&&item.kind==="GUIDE"));
  await assert.rejects(service.saveBoardEntry({category:token,title:"stale",content:"stale",enabled:true},entryId,0,staffId),/변경/);
  await service.saveBoardCategory({name:`${token}_renamed`,sortOrder:2},categoryId,0,staffId);
  result=await service.listKnowledgeBoard();row=result.entries.find(x=>x.entryId===entryId);
  assert.equal(row.category,`${token}_renamed`);assert.equal(row.title,"질문 수정");assert.equal(row.content,"답변 수정");assert.equal(row.enabled,1);assert.equal(row.revision,2);
  const [[afterFood]]=await c.execute("SELECT kind,menu_id,food_details,category FROM ai_knowledge_entries WHERE entry_id=?",[legacyId]);assert.equal(afterFood.kind,"FOOD");assert.equal(afterFood.food_details,foodDetails);assert.equal(afterFood.category,`${token}_renamed`);
  const [[afterFaq]]=await c.execute("SELECT kind,title,content,category FROM ai_knowledge_entries WHERE entry_id=?",[faq.insertId]);assert.deepEqual(afterFaq,{kind:"FAQ",title:"질문 변경",content:"답변 변경",category:`${token}_renamed`});
  assert.equal(result.categories.find(x=>x.categoryId===categoryId).sortOrder,2);
  await assert.rejects(service.saveBoardCategory({name:"stale",sortOrder:0},categoryId,0,staffId),/변경/);
  console.log(JSON.stringify({database:identity.name,registration:"PASS",menuOptional:"PASS",duplicates:"PASS",editAndOnOff:"PASS",categoryRenameAndOrder:"PASS",revisionConflict:"PASS"}));
}finally{
  if(staffId)await c.execute("DELETE FROM audit_logs WHERE staff_id=?",[staffId]);
  if(staffId)await c.execute("DELETE FROM ai_knowledge_entries WHERE created_by_staff_id=?",[staffId]);
  if(categoryId)await c.execute("DELETE FROM ai_knowledge_categories WHERE category_id=? AND name IN (?,?)",[categoryId,token,`${token}_renamed`]);
  await c.execute("DELETE FROM ai_knowledge_categories WHERE name=?",[`${token}_legacy`]);
  if(staffId)await c.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?",[staffId,token]);
  if(pool)await pool.end();const after=await snapshot();assert.deepEqual(after,before,"protected data changed");console.log(JSON.stringify({protectedHash:"MATCH",syntheticRemaining:0}));await c.end();
}
