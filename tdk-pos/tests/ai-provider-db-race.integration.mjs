import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import {eq,and,like,sql} from "drizzle-orm";

dotenv.config({path:".env.local",quiet:true});
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const config={host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST"};
const locker=await mysql.createConnection(config),observer=await mysql.createConnection(config);
const {db:realDb,pool}=await import("../src/db/index.ts");
const schema=await import("../src/db/schema.ts");
const id=`ai2f2-provider-${randomUUID()}`,tag=`AI2F2P-${randomUUID().slice(0,8)}`;
const oldFetch=globalThis.fetch;let actorId,inserted=false,locked=false,releaseFirst,releaseBoundary;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function wrapTx(tx){return new Proxy(tx,{get(target,key){
  if(key==="select") return (...args)=>{const chain=target.select(...args);return new Proxy(chain,{get(q,k){
    if(k==="from") return table=>{
      if(table===schema.systemSettings) return {where(){return {for:async()=>[{settingValue:JSON.stringify({enabled:true,parts:1,keyGeneration:globalThis.__raceGeneration})}]}}};
      if(table===schema.aiModelPrices && globalThis.__raceFailPriceQuery) return {where(){return {for:async()=>{
        try {return await target.execute(sql`SELECT * FROM ai2f2_intentionally_missing_table`);}
        catch(error){globalThis.__racePriceQueryError=error.cause?.code ?? error.code;throw error;}
      }}}};
      return q.from(table);
    };
    const v=Reflect.get(q,k,q);return typeof v==="function" ? v.bind(q) : v;
  }});};
  const value=Reflect.get(target,key,target);return typeof value==="function" ? value.bind(target) : value;
}});}
globalThis.__raceDb=new Proxy(realDb,{get(target,key){if(key==="transaction")return async fn=>{const committed=await target.transaction(async tx=>{
  const result=await fn(wrapTx(tx));
  if(globalThis.__raceForceCommitFailure){
    const [rows]=await tx.execute(sql`SELECT CONNECTION_ID() AS id`);const connectionId=Number(rows[0].id);
    assert.ok(Number.isSafeInteger(connectionId) && connectionId>0 && connectionId!==globalThis.__raceLockerId && connectionId!==globalThis.__raceObserverId);
    await observer.query(`KILL CONNECTION ${connectionId}`);
    globalThis.__raceKilledId=connectionId;
  }
  return result;
});if(globalThis.__raceAfterCommit) await globalThis.__raceAfterCommit();return committed;};const value=Reflect.get(target,key,target);return typeof value==="function" ? value.bind(target) : value;}});
globalThis.__raceModelId=id;globalThis.__raceGeneration=Date.now();
globalThis.__raceCaps={maxInputUsd:"1",maxCachedInputUsd:"1",maxOutputUsd:"2",revision:0,updatedAt:null,updatedByStaffId:null,updatedByName:null};
try {
  const [[a]]=await locker.query("SELECT DATABASE() db,CONNECTION_ID() id"),[[b]]=await observer.query("SELECT DATABASE() db,CONNECTION_ID() id"),[[c]]=await pool.query("SELECT DATABASE() db,CONNECTION_ID() id");
  assert.equal(a.db,"TDK_POS_TEST");assert.equal(b.db,"TDK_POS_TEST");assert.equal(c.db,"TDK_POS_TEST");assert.equal(new Set([a.id,b.id,c.id]).size,3);
  globalThis.__raceLockerId=a.id;globalThis.__raceObserverId=b.id;
  const [staff]=await realDb.insert(schema.staff).values({staffCode:tag,name:tag,role:"MANAGER",isActive:1,adminEnabled:1}).$returningId();actorId=staff.staffId;
  await realDb.insert(schema.aiModels).values({modelId:id,displayName:"Synthetic provider race",textVerified:1,textSource:"https://developers.openai.com/api/docs/models",textVerifiedAt:new Date("2026-01-01T00:00:00Z"),enabled:1,orderEnabled:1,translationEnabled:1,createdByStaffId:actorId,updatedByStaffId:actorId});inserted=true;
  const [management,provider]=await Promise.all([import("../src/lib/ai-model-management.ts"),import("../src/lib/openai-provider.ts")]);
  const price={modelId:id,revision:0,currentPriceVersion:null,pendingReviews:[],currency:"USD",unitTokens:1000000,contextProfile:"SHORT_272K",surchargeProfile:"NONE_FOR_REQUEST",serviceTier:"default",boundedRatesVerified:true,inputUsd:"0.10",cachedInputUsd:"0.01",cacheStatus:"PRICED",outputUsd:"0.50",conditions:"Synthetic standard request conditions",sourceUrl:"https://developers.openai.com/api/docs/pricing",verifiedAt:"2026-01-01",effectiveFrom:"2026-01-01T00:00:00Z"};
  const firstPrice=await management.approveManualManagedPrice(price,actorId);
  let calls=0,delayNext=false,started;
  let startedPromise=new Promise(resolve=>{started=resolve;});
  globalThis.fetch=async url=>{
    assert.equal(url,"https://api.openai.com/v1/responses");calls++;
    if(delayNext){delayNext=false;started();await new Promise(resolve=>{releaseFirst=resolve;});}
    return Response.json({id:"synthetic_response",model:id,status:"completed",output:[{type:"message",content:[{type:"output_text",text:"ok"}]}]});
  };
  for(const [column,purpose] of [["enabled","ORDER"],["order_enabled","ORDER"],["translation_enabled","TRANSLATION"]]) {
    const beforeCalls=calls;
    await locker.beginTransaction();locked=true;
    await locker.execute(`UPDATE ai_models SET ${column}=0,revision=revision+1 WHERE model_id=?`,[id]);
    const pending=provider.generateOpenAiText({purpose,instructions:"test",message:"test"});
    assert.equal(await Promise.race([pending.then(()=>"settled"),delay(250).then(()=>"waiting")]),"waiting");
    assert.equal(calls,beforeCalls);await locker.commit();locked=false;
    assert.equal((await pending).record.success,false);assert.equal(calls,beforeCalls);
    if(column!=="enabled") {
      const otherPurpose=purpose==="ORDER" ? "TRANSLATION" : "ORDER";
      assert.equal((await provider.generateOpenAiText({purpose:otherPurpose,instructions:"test",message:"test"})).record.success,true);
      assert.equal(calls,beforeCalls+1);
    }
    await locker.execute(`UPDATE ai_models SET ${column}=1,revision=revision+1 WHERE model_id=?`,[id]);
  }
  const committed=Promise.withResolvers(),continueSend=Promise.withResolvers();releaseBoundary=continueSend.resolve;
  globalThis.__raceAfterCommit=async()=>{delete globalThis.__raceAfterCommit;committed.resolve();await continueSend.promise;};
  const boundaryCall=provider.generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"});
  await Promise.race([committed.promise,delay(5000).then(()=>{throw Error("authorization did not commit");})]);
  const beforeBoundary=calls;
  await locker.execute("UPDATE ai_models SET enabled=0,revision=revision+1 WHERE model_id=?",[id]);
  assert.equal((await provider.generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"})).record.success,false);
  assert.equal(calls,beforeBoundary);continueSend.resolve();releaseBoundary=null;
  assert.equal((await boundaryCall).record.success,true);assert.equal(calls,beforeBoundary+1);
  await locker.execute("UPDATE ai_models SET enabled=1,revision=revision+1 WHERE model_id=?",[id]);
  const beforeSnapshots=calls;
  globalThis.__raceFailPriceQuery=true;
  const queryFailure=await provider.generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"});
  globalThis.__raceFailPriceQuery=false;
  assert.equal(globalThis.__racePriceQueryError,"ER_NO_SUCH_TABLE");
  assert.equal(queryFailure.record.success,false);assert.equal(queryFailure.record.priceSnapshot,null);assert.equal(calls,beforeSnapshots);
  globalThis.__raceForceCommitFailure=true;
  const commitFailure=await provider.generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"});
  globalThis.__raceForceCommitFailure=false;
  assert.ok(globalThis.__raceKilledId);assert.equal(commitFailure.record.success,false);assert.equal(commitFailure.record.priceSnapshot,null);assert.equal(calls,beforeSnapshots);
  delayNext=true;const first=provider.generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"});
  await Promise.race([startedPromise,delay(5000).then(()=>{throw Error("mock transport did not start");})]);
  const [[model]]=await observer.execute("SELECT revision,current_price_version FROM ai_models WHERE model_id=?",[id]);
  const approval=management.approveManualManagedPrice({...price,revision:model.revision,currentPriceVersion:firstPrice.priceVersion,inputUsd:"0.20",cachedInputUsd:"0.02",outputUsd:"0.60",effectiveFrom:"2026-02-01T00:00:00Z"},actorId);
  const secondPrice=await Promise.race([approval,delay(5000).then(()=>{throw Error("price approval blocked while response pending");})]);
  globalThis.__raceCaps={...globalThis.__raceCaps,maxInputUsd:"0.15"};
  assert.equal((await provider.generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"})).record.success,false);
  assert.equal(calls,beforeSnapshots+1,"The test cap must be checked against the new price");
  globalThis.__raceCaps={...globalThis.__raceCaps,maxInputUsd:"1"};
  const second=await provider.generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"});
  assert.equal(second.record.success,true);assert.equal(second.record.priceSnapshot.priceVersion,secondPrice.priceVersion);
  assert.equal(second.record.priceSnapshot.inputUsd,"0.200000000");assert.equal(second.record.priceSnapshot.cachedInputUsd,"0.020000000");assert.equal(second.record.priceSnapshot.outputUsd,"0.600000000");
  assert.equal(second.record.priceSnapshot.conditions,price.conditions);
  await locker.beginTransaction();locked=true;
  await locker.execute("UPDATE ai_models SET enabled=0,revision=revision+1 WHERE model_id=?",[id]);
  await locker.commit();locked=false;
  assert.equal((await provider.generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"})).record.success,false);
  assert.equal(calls,beforeSnapshots+2,"A request authorized after model OFF must not start transport");
  releaseFirst();releaseFirst=null;const firstResult=await first;
  assert.equal(firstResult.record.success,true);assert.equal(firstResult.record.priceSnapshot.priceVersion,firstPrice.priceVersion);
  assert.equal(firstResult.record.priceSnapshot.inputUsd,"0.100000000");assert.equal(firstResult.record.priceSnapshot.cachedInputUsd,"0.010000000");assert.equal(firstResult.record.priceSnapshot.outputUsd,"0.500000000");assert.equal(calls,beforeSnapshots+2);
  assert.equal(firstResult.record.priceSnapshot.conditions,price.conditions);
  console.log("PASS DB-backed provider model/purpose locks and price A/B snapshot; credential, settings, runtime and caps are isolated test stubs");
} finally {
  if(releaseBoundary)releaseBoundary();if(releaseFirst)releaseFirst();if(locked)await locker.rollback();globalThis.fetch=oldFetch;
  if(inserted)await realDb.transaction(async tx=>{
    await tx.delete(schema.auditLogs).where(and(eq(schema.auditLogs.entityType,"AI_MODEL"),like(schema.auditLogs.description,`%${id}%`)));
    await tx.delete(schema.aiModelPriceReviews).where(eq(schema.aiModelPriceReviews.modelId,id));
    await tx.update(schema.aiModels).set({currentPriceVersion:null}).where(eq(schema.aiModels.modelId,id));
    await tx.delete(schema.aiModelPrices).where(eq(schema.aiModelPrices.modelId,id));await tx.delete(schema.aiModels).where(eq(schema.aiModels.modelId,id));
  });
  if(actorId)await realDb.delete(schema.staff).where(eq(schema.staff.staffId,actorId));
  for(const [name,sql,arg] of [["models","SELECT COUNT(*) n FROM ai_models WHERE model_id=?",id],["prices","SELECT COUNT(*) n FROM ai_model_prices WHERE model_id=?",id],["reviews","SELECT COUNT(*) n FROM ai_model_price_reviews WHERE model_id=?",id],["staff","SELECT COUNT(*) n FROM staff WHERE staff_code=?",tag],["audit","SELECT COUNT(*) n FROM audit_logs WHERE description LIKE ?",`%${id}%`]]) {const [[row]]=await observer.execute(sql,[arg]);assert.equal(row.n,0,`${name} cleanup`);}
  console.log("PASS independent synthetic model/price/review/staff/audit cleanup");
  delete globalThis.__raceDb;delete globalThis.__raceModelId;delete globalThis.__raceGeneration;delete globalThis.__raceCaps;
  delete globalThis.__raceFailPriceQuery;delete globalThis.__racePriceQueryError;delete globalThis.__raceForceCommitFailure;delete globalThis.__raceKilledId;delete globalThis.__raceLockerId;delete globalThis.__raceObserverId;delete globalThis.__raceAfterCommit;
  await locker.end();await observer.end();await pool.end();
}
