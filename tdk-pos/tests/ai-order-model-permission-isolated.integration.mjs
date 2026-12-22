import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({path:".env.local",quiet:true});
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const options={host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST"};
const direct=await mysql.createConnection(options), pool=mysql.createPool({...options,connectionLimit:1});
const tables=["system_settings","staff","audit_logs","ai_models","ai_model_prices","ai_model_price_reviews","ai_model_discovery_snapshots","ai_model_discoveries","ai_cost_reservations","ai_dispatch_requests"];
async function snapshot(){const result={};for(const table of tables){const [rows]=await direct.query(`SELECT * FROM \`${table}\``);result[table]=createHash("sha256").update(JSON.stringify(rows.map(JSON.stringify).sort())).digest("hex");}return result;}
let before;
try {
  assert.equal((await direct.query("SELECT DATABASE() AS name"))[0][0].name,"TDK_POS_TEST");
  before=await snapshot();
  const conn=await pool.getConnection();
  for(const table of tables) {
    await conn.query(`CREATE TEMPORARY TABLE \`tmp_${table}\` LIKE \`${table}\``);
    await conn.query(`ALTER TABLE \`tmp_${table}\` RENAME TO \`${table}\``);
  }
  conn.release(); globalThis.__tdkonMysqlPool=pool;
  const {db}=await import("../src/db/index.ts"), schema=await import("../src/db/schema.ts"), {eq}=await import("drizzle-orm");
  const management=await import("../src/lib/ai-model-management.ts"), settings=await import("../src/lib/ai-settings.ts");
  const {AI_DEFAULTS}=await import("../src/lib/ai-settings-model.ts");
  const modelId="gpt-6-luna", now=new Date(); now.setMilliseconds(0); const stamp=now.toISOString();
  await db.insert(schema.systemSettings).values([
    {settingKey:"api_openai_v1_meta",settingValue:JSON.stringify({enabled:true,suffix:"test",parts:1,revision:0,keyGeneration:1})},
    {settingKey:"api_openai_v1_models",settingValue:JSON.stringify({generation:1,ids:[modelId],checkedAt:stamp})},
    {settingKey:"api_openai_v1_connection",settingValue:JSON.stringify({generation:1,status:"OK",checkedAt:stamp})},
  ]);
  await db.insert(schema.aiModelDiscoverySnapshots).values({keyGeneration:1,checkedAt:now,status:"OK"});
  await db.insert(schema.aiModelDiscoveries).values({keyGeneration:1,modelId,checkedAt:now});
  await management.registerManagedModel({modelId,displayName:"synthetic"},1);
  const approved=await management.approveManualManagedPrice({modelId,revision:0,currentPriceVersion:null,pendingReviews:[],currency:"USD",unitTokens:1000000,
    contextProfile:"SHORT_272K",surchargeProfile:"NONE_FOR_REQUEST",boundedRatesVerified:true,inputUsd:"0.1",cachedInputUsd:"0.01",cacheStatus:"PRICED",
    outputUsd:"0.5",serviceTier:"default",conditions:"Standard synthetic pricing",sourceUrl:"https://developers.openai.com/api/docs/pricing",verifiedAt:"2026-01-01",effectiveFrom:"2026-01-01T00:00:00Z"},1);
  const same={modelId,inputUsd:"0.1",cachedInputUsd:"0.01",cacheStatus:"PRICED",outputUsd:"0.5"};
  assert.equal(await management.flagOfficialPriceChanges([same],1),0);
  const cache=await import("../src/lib/ai-official-lookup-cache.ts");
  const lookup={models:{source:"https://developers.openai.com/api/docs/models/all.md",checkedAt:stamp,data:[{modelId,name:"synthetic"}]},
    prices:{source:"https://developers.openai.com/api/docs/pricing.md",checkedAt:stamp,data:[{...same,inputUsd:"0.2"}]},attempt:{attemptedAt:stamp,priceStatus:"OK",modelStatus:"OK"}};
  await pool.query("ALTER TABLE ai_model_price_reviews RENAME TO tmp_saved_reviews");
  await pool.query("CREATE TEMPORARY TABLE ai_model_price_reviews (invalid_column INT)");
  try {await assert.rejects(cache.saveOfficialLookupCache(lookup,1));}
  finally {await pool.query("DROP TEMPORARY TABLE ai_model_price_reviews");await pool.query("ALTER TABLE tmp_saved_reviews RENAME TO ai_model_price_reviews");}
  assert.deepEqual(await cache.getOfficialLookupCache(),{models:null,prices:null,attempt:null});
  const savedCache=await cache.saveOfficialLookupCache(lookup,1);
  assert.equal(savedCache.attempt.flagged,1);assert.equal(savedCache.attempt.reviewStatus,"OK");
  const [auditBeforeRestore]=await pool.query("SELECT COUNT(*) n FROM audit_logs");
  assert.deepEqual(await cache.getOfficialLookupCache(),savedCache);
  const [auditAfterRestore]=await pool.query("SELECT COUNT(*) n FROM audit_logs");assert.equal(auditAfterRestore[0].n,auditBeforeRestore[0].n);
  assert.equal(await management.flagOfficialPriceChanges([{...same,inputUsd:"0.2"}],1),0);
  let state=(await management.listManagedModels(modelId)).models[0];assert.equal(state.priceApprovalStatus,"REAPPROVAL_REQUIRED");assert.equal(state.currentPriceVersion,approved.priceVersion);
  await management.approveManualManagedPrice({modelId,revision:state.revision,currentPriceVersion:approved.priceVersion,pendingReviews:state.priceReviews.filter(r=>r.status==="PENDING").map(r=>({reviewId:r.reviewId,revision:r.revision})),currency:"USD",unitTokens:1000000,
    contextProfile:"SHORT_272K",surchargeProfile:"NONE_FOR_REQUEST",boundedRatesVerified:true,inputUsd:"0.2",cachedInputUsd:"0.01",cacheStatus:"PRICED",
    outputUsd:"0.5",serviceTier:"default",conditions:"Standard synthetic pricing",sourceUrl:"https://developers.openai.com/api/docs/pricing",verifiedAt:"2026-01-01",effectiveFrom:"2026-02-01T00:00:00Z"},1);
  state=(await management.listManagedModels(modelId)).models[0];assert.equal(state.priceApprovalStatus,"APPROVED");
  await management.updateManagedModel({modelId,revision:state.revision,displayName:"synthetic",notes:"",textVerified:true,textSource:"https://developers.openai.com/api/docs/models",textVerifiedAt:"2026-01-01",shutdownAt:null,enabled:true,orderEnabled:false,translationEnabled:false},1);
  const selected={...AI_DEFAULTS,orderModel:modelId};
  let view=(await management.listManagedModels(modelId)).models[0];
  assert.equal(view.orderSelectionEligible,true);assert.equal(view.orderPolicyEligible,false);
  // The old successful compatibility catalog remains present through each failure.
  const policy = generation => db.transaction(tx=>management.getManagedCallPolicyInTransaction(tx,{modelId,purpose:"ORDER",keyGeneration:generation}));
  await db.delete(schema.aiModelDiscoverySnapshots).where(eq(schema.aiModelDiscoverySnapshots.keyGeneration,1));
  assert.equal((await management.listManagedModels(modelId)).models[0].orderSelectionEligible,false);
  await db.insert(schema.aiModelDiscoverySnapshots).values({keyGeneration:1,checkedAt:now,status:"OK"});
  await db.update(schema.systemSettings).set({settingValue:JSON.stringify({generation:1,status:"NETWORK_ERROR",checkedAt:stamp})}).where(eq(schema.systemSettings.settingKey,"api_openai_v1_connection"));
  assert.equal((await management.listManagedModels(modelId)).models[0].orderSelectionEligible,false);
  assert.ok((await policy(1)).reasons.includes("API_ACCESS_UNCONFIRMED"));
  await assert.rejects(settings.saveAiSettings(selected,0,1,undefined,true),settings.AiSettingsValidationError);
  await db.update(schema.systemSettings).set({settingValue:JSON.stringify({generation:1,status:"OK",checkedAt:stamp})}).where(eq(schema.systemSettings.settingKey,"api_openai_v1_connection"));
  await db.update(schema.systemSettings).set({settingValue:JSON.stringify({generation:1,status:"OK",checkedAt:new Date(now.getTime()+1000).toISOString()})}).where(eq(schema.systemSettings.settingKey,"api_openai_v1_connection"));
  assert.equal((await management.listManagedModels(modelId)).models[0].orderSelectionEligible,false);
  await db.update(schema.systemSettings).set({settingValue:JSON.stringify({generation:1,status:"OK",checkedAt:stamp})}).where(eq(schema.systemSettings.settingKey,"api_openai_v1_connection"));
  await db.update(schema.aiModelDiscoverySnapshots).set({status:"FAILED"}).where(eq(schema.aiModelDiscoverySnapshots.keyGeneration,1));
  assert.equal((await management.listManagedModels(modelId)).models[0].orderSelectionEligible,false);
  await db.update(schema.aiModelDiscoverySnapshots).set({status:"OK"}).where(eq(schema.aiModelDiscoverySnapshots.keyGeneration,1));
  await db.delete(schema.aiModelDiscoveries).where(eq(schema.aiModelDiscoveries.modelId,modelId));
  assert.equal((await management.listManagedModels(modelId)).models[0].orderSelectionEligible,false);
  await db.insert(schema.aiModelDiscoveries).values({keyGeneration:1,modelId,checkedAt:now});
  assert.ok((await policy(2)).reasons.includes("API_ACCESS_UNCONFIRMED"));
  assert.equal((await management.listManagedModels(modelId)).models[0].orderSelectionEligible,true);
  await assert.rejects(settings.saveAiSettings(selected,0,1),settings.AiSettingsValidationError);
  view=(await management.listManagedModels(modelId)).models[0];assert.deepEqual([view.orderEnabled,view.translationEnabled],[0,0]);
  await settings.saveAiSettings(selected,0,1,undefined,true);
  view=(await management.listManagedModels(modelId)).models[0];assert.deepEqual([view.orderEnabled,view.translationEnabled],[1,0]);
  assert.equal(view.orderPolicyEligible,true);
  assert.equal((await policy(1)).allowed,true);
  await db.update(schema.systemSettings).set({settingValue:JSON.stringify({generation:1,status:"AUTH_FAILED",checkedAt:stamp})}).where(eq(schema.systemSettings.settingKey,"api_openai_v1_connection"));
  assert.equal((await policy(1)).allowed,false);
  assert.ok((await policy(1)).reasons.includes("API_ACCESS_UNCONFIRMED"));
  await assert.rejects(settings.saveAiSettings({...selected,translationModel:modelId},1,1,undefined,false,true),settings.AiSettingsValidationError);
  assert.equal((await settings.getAiSettings()).settings.orderModel,modelId);
  assert.equal(JSON.parse((await db.select().from(schema.systemSettings).where(eq(schema.systemSettings.settingKey,"api_openai_v1_models")))[0].settingValue).ids[0],modelId);
  await db.update(schema.systemSettings).set({settingValue:JSON.stringify({generation:1,status:"OK",checkedAt:stamp})}).where(eq(schema.systemSettings.settingKey,"api_openai_v1_connection"));
  assert.equal((await policy(1)).allowed,true);
  const saved=await settings.getAiSettings();assert.equal(saved.settings.orderModel,modelId);assert.equal(saved.settings.orderEnabled,false);assert.equal(saved.settings.translationEnabled,false);
  await assert.rejects(settings.saveAiSettings(selected,0,1,undefined,true),settings.AiSettingsConflict);
  await db.update(schema.aiModels).set({enabled:0,orderEnabled:0}).where(eq(schema.aiModels.modelId,modelId));
  await assert.rejects(settings.saveAiSettings(selected,1,1,undefined,true),settings.AiSettingsValidationError);
  view=(await management.listManagedModels(modelId)).models[0];assert.equal(view.orderEnabled,0);
  assert.equal((await settings.getAiSettings()).settings.orderModel,modelId);
  await db.update(schema.aiModels).set({enabled:1,priceReviewRequired:1}).where(eq(schema.aiModels.modelId,modelId));
  await assert.rejects(settings.saveAiSettings(selected,1,1,undefined,true),settings.AiSettingsValidationError);
  view=(await management.listManagedModels(modelId)).models[0];assert.equal(view.orderEnabled,0);
  await db.update(schema.aiModels).set({priceReviewRequired:0}).where(eq(schema.aiModels.modelId,modelId));
  await db.update(schema.systemSettings).set({settingValue:JSON.stringify({enabled:false,suffix:"test",parts:1,revision:0,keyGeneration:1})}).where(eq(schema.systemSettings.settingKey,"api_openai_v1_meta"));
  await assert.rejects(settings.saveAiSettings(selected,1,1,undefined,true),settings.AiSettingsValidationError);
  view=(await management.listManagedModels(modelId)).models[0];assert.equal(view.orderEnabled,0);assert.equal(view.orderSelectionEligible,false);
  await db.update(schema.systemSettings).set({settingValue:JSON.stringify({enabled:true,suffix:"test",parts:1,revision:0,keyGeneration:1})}).where(eq(schema.systemSettings.settingKey,"api_openai_v1_meta"));
  await settings.saveAiSettings(selected,1,1,undefined,true);
  view=(await management.listManagedModels(modelId)).models[0];assert.deepEqual([view.orderEnabled,view.translationEnabled],[1,0]);
  assert.equal((await settings.getAiSettings()).revision,2);
  const withTranslation={...selected,translationModel:modelId};
  assert.equal(view.translationSelectionEligible,true);assert.equal(view.translationPolicyEligible,false);
  await assert.rejects(settings.saveAiSettings(withTranslation,2,1),settings.AiSettingsValidationError);
  await settings.saveAiSettings(withTranslation,2,1,undefined,false,true);
  view=(await management.listManagedModels(modelId)).models[0];assert.deepEqual([view.orderEnabled,view.translationEnabled],[1,1]);
  const final=await settings.getAiSettings();assert.equal(final.settings.translationModel,modelId);assert.equal(final.settings.translationEnabled,false);
  const version=view.currentPriceVersion, beforeArchiveRevision=view.revision;
  await management.archiveManagedModel({modelId,revision:beforeArchiveRevision},1);
  assert.equal((await management.listManagedModels()).models.length,0);
  view=(await management.listManagedModels(modelId)).models[0];assert.equal(view.archived,true);assert.equal(view.enabled,0);assert.equal(view.currentPriceVersion,version);
  assert.equal((await management.listManagedModels(undefined,true)).models.length,1);
  await assert.rejects(management.setManagedModelEnabled({modelId,revision:view.revision,enabled:true},1),management.ModelConflict);
  await assert.rejects(management.archiveManagedModel({modelId,revision:beforeArchiveRevision},1),management.ModelConflict);
  assert.equal((await db.transaction(tx=>management.getManagedCallPolicyInTransaction(tx,{modelId,purpose:"ORDER",keyGeneration:1}))).allowed,false);
  assert.equal((await settings.getAiSettings()).settings.orderModel,modelId);
  const restored=await management.registerManagedModel({modelId,displayName:"replacement"},1);assert.equal(restored.restored,true);
  view=(await management.listManagedModels()).models[0];assert.equal(view.archived,false);assert.equal(view.enabled,0);assert.equal(view.currentPriceVersion,version);assert.equal(view.displayName,"synthetic");
  await assert.rejects(management.registerManagedModel({modelId,displayName:"duplicate"},1),management.ModelConflict);
  const daily=await import("../src/lib/ai-daily-cost.ts");
  assert.equal((await db.transaction(tx=>daily.getAiDailyCostInTransaction(tx))).enforcement,"NOT_CONFIGURED");
  await daily.saveAiDailyBudget({budget:"1000000000",revision:0},1);
  const dailyView=await db.transaction(tx=>daily.getAiDailyCostInTransaction(tx));
  assert.equal(dailyView.budget,"1000000000");assert.equal(dailyView.enforcement,"RESERVATION_ENFORCED");
  await assert.rejects(daily.saveAiDailyBudget({budget:"0",revision:0},1),/BUDGET_CONFLICT/);
  console.log("PASS explicit order permission, OFF preservation, disabled rollback and revision conflict");
} finally {
  await pool.end(); delete globalThis.__tdkonMysqlPool;
  if(before){assert.deepEqual(await snapshot(),before);console.log("PASS persistent TEST DB hashes unchanged");}
  await direct.end();
}
