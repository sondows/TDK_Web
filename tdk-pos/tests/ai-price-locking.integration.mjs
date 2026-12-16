import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({path:".env.local",quiet:true});
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const config={host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST"};
const [locker,observer]=await Promise.all([mysql.createConnection(config),mysql.createConnection(config)]);
const [{db,pool},schema,orm,management]=await Promise.all([import("../src/db/index.ts"),import("../src/db/schema.ts"),import("drizzle-orm"),import("../src/lib/ai-model-management.ts")]);
const id=`ai2f2-${randomUUID()}`,tag=`AI2F2-${randomUUID().slice(0,8)}`;
const staffIds=[];let inserted=false,locked=false;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try {
  const [[a]]=await locker.query("SELECT DATABASE() db, CONNECTION_ID() id");
  const [[b]]=await observer.query("SELECT DATABASE() db, CONNECTION_ID() id");
  const [[app]]=await pool.query("SELECT DATABASE() db, CONNECTION_ID() id");
  assert.equal(a.db,"TDK_POS_TEST");assert.equal(b.db,"TDK_POS_TEST");assert.equal(app.db,"TDK_POS_TEST");
  assert.equal(new Set([a.id,b.id,app.id]).size,3,"Independent DB connections are required");
  for(let i=0;i<2;i++){const [person]=await db.insert(schema.staff).values({staffCode:`${tag}-${i}`,name:tag,role:"MANAGER",isActive:1,adminEnabled:1}).$returningId();staffIds.push(person.staffId);}
  await db.insert(schema.aiModels).values({modelId:id,displayName:"Synthetic lock model",enabled:1,orderEnabled:1,translationEnabled:1,createdByStaffId:staffIds[0],updatedByStaffId:staffIds[0]});inserted=true;
  const price={modelId:id,revision:0,currentPriceVersion:null,pendingReviews:[],currency:"USD",unitTokens:1000000,
    contextProfile:"SHORT_272K",surchargeProfile:"NONE_FOR_REQUEST",serviceTier:"default",boundedRatesVerified:true,
    inputUsd:"0.10",cachedInputUsd:"0.01",cacheStatus:"PRICED",outputUsd:"0.50",conditions:"Synthetic verified request profile",
    sourceUrl:"https://developers.openai.com/api/docs/pricing",verifiedAt:"2026-01-01",effectiveFrom:"2026-01-01T00:00:00Z"};
  const initial=await management.approveManualManagedPrice(price,staffIds[0]);
  await locker.beginTransaction();locked=true;
  await locker.execute("SELECT model_id FROM ai_models WHERE model_id=? FOR UPDATE",[id]);
  const stale=management.approveManualManagedPrice({...price,revision:1,currentPriceVersion:initial.priceVersion,inputUsd:"0.11",effectiveFrom:"2026-02-01T00:00:00Z"},staffIds[1]).then(value=>({value}),error=>({error}));
  assert.equal(await Promise.race([stale.then(()=>"settled"),delay(300).then(()=>"waiting")]),"waiting","Approval must wait on the independent row lock");
  await locker.execute("UPDATE ai_models SET display_name=?,enabled=0,revision=revision+1 WHERE model_id=?",["Committed synthetic update",id]);
  await locker.commit();locked=false;
  const staleResult=await stale;assert.ok(staleResult.error instanceof management.ModelConflict);
  const [[afterUpdate]]=await observer.execute("SELECT revision,display_name,current_price_version FROM ai_models WHERE model_id=?",[id]);
  assert.equal(afterUpdate.revision,2);assert.equal(afterUpdate.display_name,"Committed synthetic update");assert.equal(afterUpdate.current_price_version,initial.priceVersion);
  await locker.beginTransaction();locked=true;
  await locker.execute("SELECT model_id FROM ai_models WHERE model_id=? FOR UPDATE",[id]);
  const contenders=["0.12","0.13"].map((amount,i)=>management.approveManualManagedPrice({...price,revision:2,currentPriceVersion:initial.priceVersion,inputUsd:amount,effectiveFrom:"2026-02-01T00:00:00Z"},staffIds[i]).then(value=>({value}),error=>({error})));
  assert.deepEqual(await Promise.all(contenders.map(p=>Promise.race([p.then(()=>"settled"),delay(300).then(()=>"waiting")]))),["waiting","waiting"]);
  await locker.commit();locked=false;
  const results=await Promise.all(contenders);
  assert.equal(results.filter(result=>result.value).length,1);assert.equal(results.filter(result=>result.error instanceof management.ModelConflict).length,1);
  const [prices]=await observer.execute("SELECT price_version,approval_status FROM ai_model_prices WHERE model_id=? ORDER BY price_version",[id]);
  assert.deepEqual(prices.map(p=>p.approval_status),["RETIRED","APPROVED"]);
  const [[final]]=await observer.execute("SELECT revision,current_price_version FROM ai_models WHERE model_id=?",[id]);
  assert.equal(final.revision,3);assert.equal(final.current_price_version,prices[1].price_version);
  const [audits]=await observer.execute("SELECT staff_id,entity_id FROM audit_logs WHERE action_type='AI_MODEL_MANUAL_PRICE_APPROVE' AND description LIKE ? ORDER BY audit_log_id",[`%${id}%`]);
  assert.equal(audits.length,2);assert.equal(audits[1].entity_id,prices[1].price_version);
  await locker.beginTransaction();locked=true;await locker.execute("SELECT model_id FROM ai_models WHERE model_id=? FOR UPDATE",[id]);
  const updates=staffIds.map((actor,i)=>management.updateManagedModel({modelId:id,revision:3,displayName:`Synthetic editor ${i}`,notes:"",textVerified:false,textSource:"",textVerifiedAt:null,shutdownAt:null,enabled:false,orderEnabled:true,translationEnabled:true},actor).then(()=>({ok:true}),error=>({error})));
  assert.deepEqual(await Promise.all(updates.map(p=>Promise.race([p.then(()=>"settled"),delay(300).then(()=>"waiting")]))),["waiting","waiting"]);
  await locker.commit();locked=false;
  const updateResults=await Promise.all(updates);
  assert.equal(updateResults.filter(result=>result.ok).length,1);assert.equal(updateResults.filter(result=>result.error instanceof management.ModelConflict).length,1);
  const [[afterEditors]]=await observer.execute("SELECT revision,enabled,order_enabled,translation_enabled FROM ai_models WHERE model_id=?",[id]);
  assert.equal(afterEditors.revision,4);assert.deepEqual([afterEditors.enabled,afterEditors.order_enabled,afterEditors.translation_enabled],[0,1,1]);
  console.log("PASS independent row lock, committed update before stale approval, and competing manual price revisions");
} finally {
  if(locked) await locker.rollback();
  if(inserted) await db.transaction(async tx=>{
    await tx.delete(schema.auditLogs).where(orm.and(orm.eq(schema.auditLogs.entityType,"AI_MODEL"),orm.like(schema.auditLogs.description,`%${id}%`)));
    await tx.delete(schema.aiModelPriceReviews).where(orm.eq(schema.aiModelPriceReviews.modelId,id));
    await tx.update(schema.aiModels).set({currentPriceVersion:null}).where(orm.eq(schema.aiModels.modelId,id));
    await tx.delete(schema.aiModelPrices).where(orm.eq(schema.aiModelPrices.modelId,id));
    await tx.delete(schema.aiModels).where(orm.eq(schema.aiModels.modelId,id));
  });
  for(const staffId of staffIds) await db.delete(schema.staff).where(orm.eq(schema.staff.staffId,staffId));
  for(const [name,sql,arg] of [["models","SELECT COUNT(*) n FROM ai_models WHERE model_id=?",id],["prices","SELECT COUNT(*) n FROM ai_model_prices WHERE model_id=?",id],
    ["reviews","SELECT COUNT(*) n FROM ai_model_price_reviews WHERE model_id=?",id],["staff","SELECT COUNT(*) n FROM staff WHERE staff_code LIKE ?",`${tag}%`],
    ["audit","SELECT COUNT(*) n FROM audit_logs WHERE description LIKE ?",`%${id}%`]]) {
    const [[row]]=await observer.execute(sql,[arg]);assert.equal(row.n,0,`${name} cleanup`);
  }
  console.log("PASS independent synthetic model/price/review/staff/audit cleanup");
  await locker.end();await observer.end();await pool.end();
}
