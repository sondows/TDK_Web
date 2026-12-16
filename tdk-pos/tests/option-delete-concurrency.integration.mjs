import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import dotenv from "dotenv";
import {eq} from "drizzle-orm";
dotenv.config({path:".env.local",quiet:true}); assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const {db,pool}=await import("../src/db/index.ts");
const {modifierGroups,modifierOptions}=await import("../src/db/schema.ts");
const {deleteCommonOption,saveCommonOption,listCommonOptions}=await import("../src/lib/common-option-management.ts");
const {saveMenuChoiceConfig}=await import("../src/lib/menu-choice-options.ts");
const {readLocalizedField}=await import("../src/lib/menu-localization.ts");
const tag=`DRACE_${randomUUID().replaceAll("-","").slice(0,16)}`;
let categoryId,menuId,groupId,pending;
try {
  const [[identity]]=await pool.query("SELECT DATABASE() AS name"); assert.equal(identity.name,"TDK_POS_TEST");
  let [r]=await pool.execute("INSERT INTO menu_categories (pos_name,is_active) VALUES (?,1)",[tag]); categoryId=Number(r.insertId);
  [r]=await pool.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,1000,1,1)",[tag,tag,categoryId]); menuId=Number(r.insertId);
  groupId=await db.transaction(tx=>saveCommonOption(tx,{id:null,expectedHash:null,managementName:tag,title:tag,active:true,defaultIndex:0,options:[{id:null,name:"A",qrDescription:"",kitchenDescription:""},{id:null,name:"B",qrDescription:"",kitchenDescription:""}]}));
  const choices=await db.select().from(modifierOptions).where(eq(modifierOptions.modifierGroupId,groupId)).orderBy(modifierOptions.sortOrder);
  const config={enabled:true,groupId,optionIds:choices.map(x=>x.modifierOptionId),title:tag,buttons:choices.map(x=>x.posName),qrDescriptions:choices.map(x=>x.qrDescription),defaultIndex:0};
  let settled=false;
  await db.transaction(async tx=>{
    await saveMenuChoiceConfig(tx,menuId,config);
    pending=db.transaction(other=>deleteCommonOption(other,groupId)).then(()=>null,error=>error).then(result=>{settled=true;return result;});
    await new Promise(resolve=>setTimeout(resolve,300)); assert.equal(settled,false,"deletion must wait for menu link lock");
  });
  assert.match(String(await pending),/연결된 메뉴가 있습니다/);
  await pool.execute("DELETE FROM menu_modifier_groups WHERE menu_id=? AND modifier_group_id=?",[menuId,groupId]);
  settled=false;
  await db.transaction(async tx=>{
    await deleteCommonOption(tx,groupId);
    pending=db.transaction(other=>saveMenuChoiceConfig(other,menuId,config)).then(()=>null,error=>error).then(result=>{settled=true;return result;});
    await new Promise(resolve=>setTimeout(resolve,300)); assert.equal(settled,false,"link must wait for deletion lock");
  });
  assert.match(String(await pending),/옵션 구성이 변경/);
  const [[links]]=await pool.execute("SELECT COUNT(*) AS n FROM menu_modifier_groups WHERE modifier_group_id=?",[groupId]); assert.equal(Number(links.n),0);
  assert.equal((await listCommonOptions()).some(entry=>entry.id===groupId),false);
  await assert.rejects(readLocalizedField({kind:"GROUP",id:groupId,field:"name"},"en"),/LOCALIZATION_TARGET_NOT_FOUND/);
  await assert.rejects(readLocalizedField({kind:"OPTION",id:choices[0].modifierOptionId,field:"name"},"en"),/LOCALIZATION_TARGET_NOT_FOUND/);
  console.log("TEST DB: concurrent linking and deletion serialize in both orders: PASS");
} finally {
  if(pending) await pending.catch(()=>{});
  if(groupId) {await pool.execute("DELETE FROM menu_modifier_groups WHERE modifier_group_id=?",[groupId]); await pool.execute("DELETE FROM modifier_options WHERE modifier_group_id=?",[groupId]); await pool.execute("DELETE FROM modifier_groups WHERE modifier_group_id=? AND management_name=?",[groupId,tag]);}
  if(menuId) await pool.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?",[menuId,tag]);
  if(categoryId) await pool.execute("DELETE FROM menu_categories WHERE category_id=? AND pos_name=?",[categoryId,tag]);
  const [[left]]=await pool.execute("SELECT COUNT(*) AS n FROM menus WHERE menu_code=?",[tag]); assert.equal(Number(left.n),0);
  await pool.end();
}
