import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import dotenv from "dotenv";
import { eq, sql } from "drizzle-orm";
dotenv.config({path:".env.local",quiet:true});
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const {db,pool}=await import("../src/db/index.ts");
const {modifierGroups,modifierOptions,menuModifierGroups}=await import("../src/db/schema.ts");
const {saveCommonOption,deleteCommonOption}=await import("../src/lib/common-option-management.ts");
const {saveMenuChoiceConfig}=await import("../src/lib/menu-choice-options.ts");
const tag=`DELETE_${randomUUID().replaceAll("-","").slice(0,16)}`;
const rollback=new Error("rollback fixture");
try {
  try { await db.transaction(async tx=>{
    const [[identity]]=await tx.execute(sql`SELECT DATABASE() AS name`); assert.equal(identity.name,"TDK_POS_TEST");
    const [category]=await tx.execute(sql`INSERT INTO menu_categories (pos_name,is_active) VALUES (${tag},1)`);
    const [menu]=await tx.execute(sql`INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (${tag},${tag},${category.insertId},1000,0,0)`);
    const id=await saveCommonOption(tx,{id:null,expectedHash:null,managementName:tag,title:"삭제 검사",active:true,defaultIndex:0,options:[{id:null,name:"선택1",qrDescription:"",kitchenDescription:"조리 지시"},{id:null,name:"선택2",qrDescription:"",kitchenDescription:""}]});
    const choices=await tx.select().from(modifierOptions).where(eq(modifierOptions.modifierGroupId,id)).orderBy(modifierOptions.sortOrder);
    const config={enabled:true,groupId:id,optionIds:choices.map(x=>x.modifierOptionId),title:"삭제 검사",buttons:choices.map(x=>x.posName),qrDescriptions:choices.map(x=>x.qrDescription),defaultIndex:0};
    await saveMenuChoiceConfig(tx,Number(menu.insertId),config);
    await assert.rejects(deleteCommonOption(tx,id),/연결된 메뉴가 있습니다/);
    await tx.delete(menuModifierGroups).where(eq(menuModifierGroups.modifierGroupId,id));
    await tx.update(modifierGroups).set({managementName:null,posName:""}).where(eq(modifierGroups.modifierGroupId,id));
    await deleteCommonOption(tx,id);
    const [group]=await tx.select().from(modifierGroups).where(eq(modifierGroups.modifierGroupId,id));
    assert.ok(group.deletedAt); assert.equal(group.isActive,0);
    const after=await tx.select().from(modifierOptions).where(eq(modifierOptions.modifierGroupId,id)).orderBy(modifierOptions.sortOrder);
    assert.deepEqual(after,choices);
    await assert.rejects(saveMenuChoiceConfig(tx,Number(menu.insertId),config),/옵션 구성이 변경/);
    await assert.rejects(deleteCommonOption(tx,id),/옵션을 찾을 수 없습니다/);
    throw rollback;
  },{isolationLevel:"read committed"}); assert.fail("fixture must roll back"); } catch(error) {if(error!==rollback) throw error;}
  const [[remaining]]=await pool.execute("SELECT COUNT(*) AS n FROM menus WHERE menu_code=?",[tag]); assert.equal(Number(remaining.n),0);
  console.log("TEST DB: inactive menu link blocks deletion; unnamed unlinked group soft-deletes; option IDs and kitchen data preserved; relinking rejected; rollback PASS");
} finally {await pool.end();}
