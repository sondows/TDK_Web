import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import dotenv from "dotenv";
import { eq, sql } from "drizzle-orm";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const { db, pool } = await import("../src/db/index.ts");
const { modifierGroups, modifierOptions, menuModifierGroups, menuLocalizationEntries } = await import("../src/db/schema.ts");
const { parseCommonOptionInput, saveCommonOption, commonOptionHash } = await import("../src/lib/common-option-management.ts");
const { saveMenuChoiceConfig } = await import("../src/lib/menu-choice-options.ts");
const { qrOptionRevisions } = await import("../src/lib/qr-option-revision.ts");
const tag = `OP4_${randomUUID().replaceAll("-","").slice(0,16)}`;
const abort = new Error("rollback synthetic option fixture");
try {
  try {
    await db.transaction(async tx => {
      const [[identity]] = await tx.execute(sql`SELECT DATABASE() AS name`); assert.equal(identity.name,"TDK_POS_TEST");
      const [category] = await tx.execute(sql`INSERT INTO menu_categories (pos_name,is_active) VALUES (${tag},1)`);
      const [first] = await tx.execute(sql`INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (${tag},${tag},${category.insertId},1000,1,1)`);
      const secondTag = `${tag}B`;
      const [second] = await tx.execute(sql`INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (${secondTag},${secondTag},${category.insertId},1000,1,1)`);
      const created = { id:null,expectedHash:null,managementName:tag,title:"익힘 선택",active:true,defaultIndex:0,
        options:[{id:null,name:"꼬들",qrDescription:"고객 안내",kitchenDescription:"조리 1"},{id:null,name:"보통",qrDescription:"",kitchenDescription:"조리 2"}] };
      assert.ok(parseCommonOptionInput(created));
      const id = await saveCommonOption(tx, created);
      let [group] = await tx.select().from(modifierGroups).where(eq(modifierGroups.modifierGroupId,id));
      let options = await tx.select().from(modifierOptions).where(eq(modifierOptions.modifierGroupId,id)).orderBy(modifierOptions.sortOrder,modifierOptions.modifierOptionId);
      const config = { enabled:true,groupId:id,optionIds:options.map(option=>option.modifierOptionId),title:group.posName,
        buttons:options.map(option=>option.posName),qrDescriptions:options.map(option=>option.qrDescription),defaultIndex:0 };
      await saveMenuChoiceConfig(tx,Number(first.insertId),config);
      await saveMenuChoiceConfig(tx,Number(second.insertId),{...config,defaultIndex:1});
      let links = await tx.select().from(menuModifierGroups).where(eq(menuModifierGroups.modifierGroupId,id)).orderBy(menuModifierGroups.menuId);
      assert.deepEqual(links.map(link=>link.posChoiceDefaultOptionId),options.map(option=>option.modifierOptionId));
      const beforeRevision = (await qrOptionRevisions(tx,[Number(first.insertId)])).get(Number(first.insertId));
      const edit = { id,expectedHash:commonOptionHash(group,options),managementName:tag,title:"익힘 선택",active:true,defaultIndex:0,
        options:options.map((option,index)=>({id:option.modifierOptionId,name:option.posName,qrDescription:option.qrDescription,kitchenDescription:index===0?"바뀐 조리":option.kitchenDescription??""})) };
      await saveCommonOption(tx,edit);
      links = await tx.select().from(menuModifierGroups).where(eq(menuModifierGroups.modifierGroupId,id)).orderBy(menuModifierGroups.menuId);
      assert.deepEqual(links.map(link=>link.posChoiceDefaultOptionId),options.map(option=>option.modifierOptionId));
      assert.notEqual((await qrOptionRevisions(tx,[Number(first.insertId)])).get(Number(first.insertId)),beforeRevision);
      [group] = await tx.select().from(modifierGroups).where(eq(modifierGroups.modifierGroupId,id));
      options = await tx.select().from(modifierOptions).where(eq(modifierOptions.modifierGroupId,id)).orderBy(modifierOptions.sortOrder,modifierOptions.modifierOptionId);
      await assert.rejects(saveCommonOption(tx,{...edit,expectedHash:commonOptionHash(group,options),active:false}),/연결된 메뉴/);
      await tx.update(modifierOptions).set({priceDelta:"125.00"}).where(eq(modifierOptions.modifierOptionId,options[0].modifierOptionId));
      options = await tx.select().from(modifierOptions).where(eq(modifierOptions.modifierGroupId,id)).orderBy(modifierOptions.sortOrder,modifierOptions.modifierOptionId);
      await tx.insert(menuLocalizationEntries).values({modifierOptionId:options[0].modifierOptionId,fieldCode:"name",localeCode:"en",translatedText:"Firm",sourceHash:"a".repeat(64),sourceKind:"FIELD_KO",manuallyEdited:1});
      const cloneInput = {...created,managementName:`${tag} copy`,cloneSource:{id,expectedHash:commonOptionHash(group,options),optionIds:options.map(option=>option.modifierOptionId)}};
      assert.ok(parseCommonOptionInput(cloneInput));
      const cloneId = await saveCommonOption(tx,cloneInput); assert.notEqual(cloneId,id);
      const cloned = await tx.select().from(modifierOptions).where(eq(modifierOptions.modifierGroupId,cloneId)).orderBy(modifierOptions.sortOrder,modifierOptions.modifierOptionId);
      assert.equal(cloned.length,2); assert.ok(cloned.every(option=>!options.some(original=>original.modifierOptionId===option.modifierOptionId)));
      assert.equal(cloned[0].priceDelta,"125.00");
      const translations = await tx.select().from(menuLocalizationEntries).where(eq(menuLocalizationEntries.modifierOptionId,cloned[0].modifierOptionId));
      assert.equal(translations[0].translatedText,"Firm"); assert.equal(translations[0].sourceHash,"a".repeat(64));
      await assert.rejects(saveCommonOption(tx,{...cloneInput,cloneSource:{...cloneInput.cloneSource,expectedHash:"0".repeat(64)}}),/복제할 옵션이 변경/);
      throw abort;
    },{isolationLevel:"read committed"});
    assert.fail("transaction must roll back");
  } catch (error) { if (error !== abort) throw error; }
  const [[remaining]] = await pool.execute("SELECT COUNT(*) AS n FROM menus WHERE menu_code=?",[tag]); assert.equal(Number(remaining.n),0);
  console.log("TDK_POS_TEST common option creation, shared menu defaults, independent clone and protected changes: PASS");
} finally { await pool.end(); }
