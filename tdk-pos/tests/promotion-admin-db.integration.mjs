import assert from "node:assert/strict";
import dotenv from "dotenv";
import { randomUUID } from "node:crypto";
dotenv.config({path:".env.local",quiet:true});
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const {pool}=await import("../src/db/index.ts");
const {savePromotion,readPromotion}=await import("../src/lib/promotion-admin.ts");
const ids=[];
try {
 const [[database]]=await pool.query("SELECT DATABASE() AS name");
 assert.equal(database.name,"TDK_POS_TEST");
 const [menus]=await pool.query(`SELECT menu_id FROM menus m WHERE is_active=1 AND price>0
  AND NOT EXISTS (SELECT 1 FROM promotions p WHERE p.menu_id=m.menu_id AND p.enabled=1) LIMIT 1`);
 assert.ok(menus[0],"No unused active test menu; refusing to modify existing promotions");
 const menuId=Number(menus[0].menu_id);
 const name=`TEST_PROMO_${randomUUID()}`;
 const input={name,menuId,kind:"N_PLUS_M",enabled:true,startsAt:null,endsAt:null,buyQuantity:2,rewardQuantity:1};
 const race=await Promise.allSettled([savePromotion(input),savePromotion({...input,name:name+"_RACE"})]);
 for (const entry of race) if (entry.status==="fulfilled") ids.push(entry.value.id);
 const winner=race.find(x=>x.status==="fulfilled");
 assert.ok(winner,"One request must succeed");
 assert.equal(race.filter(x=>x.status==="fulfilled").length,1);
 assert.equal(race.find(x=>x.status==="rejected").reason.code,"PROMOTION_OVERLAP");
 let current=await readPromotion(winner.value.id);
 assert.equal(current.revision,1);
 await assert.rejects(()=>savePromotion(input,current.id,99),{code:"REVISION_CONFLICT"});
 current=await savePromotion({...input,name:name+"_EDIT",buyQuantity:3},current.id,current.revision);
 assert.equal(current.revision,2);
 let [versions]=await pool.query("SELECT revision,rule_snapshot FROM promotion_versions WHERE promotion_id=? ORDER BY revision",[current.id]);
 assert.deepEqual(versions.map(row=>Number(row.revision)),[1,2]);
 assert.equal(JSON.parse(versions[0].rule_snapshot).buyQuantity,2);
 current=await savePromotion({...input,name:name+"_EDIT",buyQuantity:3,enabled:false},current.id,current.revision);
 assert.equal(current.enabled,false);
 const replacement=await savePromotion({...input,name:name+"_REPLACEMENT"});
 ids.push(replacement.id);
 assert.ok(replacement.enabled);
 console.log("Promotion DB PASS: concurrent overlap, revision conflict, version snapshots, OFF and replacement");
}finally{
 const connection=await pool.getConnection();
 try{
  await connection.beginTransaction();
  for(const id of ids){
   const [rows]=await connection.query("SELECT name FROM promotions WHERE promotion_id=? FOR UPDATE",[id]);
   if(!rows[0]?.name?.startsWith("TEST_PROMO_"))throw Error("Refusing to delete non-test promotion");
   await connection.execute("DELETE FROM promotion_versions WHERE promotion_id=?",[id]);
   await connection.execute("DELETE FROM promotions WHERE promotion_id=?",[id]);
  }
  await connection.commit();
 }catch(error){await connection.rollback();throw error;}finally{connection.release();await pool.end();}
}
