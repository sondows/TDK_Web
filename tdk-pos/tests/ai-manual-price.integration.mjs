import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({path:".env.local",quiet:true});
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const [{db,pool},schema,orm,management]=await Promise.all([import("../src/db/index.ts"),import("../src/db/schema.ts"),import("drizzle-orm"),import("../src/lib/ai-model-management.ts")]);
const direct=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST"});
const id=`ai2e3-${randomUUID()}`;
let inserted=false;
try {
  assert.equal((await direct.query("SELECT DATABASE() db"))[0][0].db,"TDK_POS_TEST");
  assert.equal((await pool.query("SELECT DATABASE() db"))[0][0].db,"TDK_POS_TEST");
  const [[owner]]=await direct.query("SELECT staff_id FROM staff WHERE role='OWNER' AND is_active=1 LIMIT 1");assert.ok(owner);
  await db.insert(schema.aiModels).values({modelId:id,displayName:"Synthetic manual pricing",createdByStaffId:owner.staff_id,updatedByStaffId:owner.staff_id});inserted=true;
  const today=new Date().toISOString().slice(0,10),now=()=>new Date().toISOString().replace(/\.\d{3}Z$/,"Z");
  const base={modelId:id,revision:0,currentPriceVersion:null,pendingReviews:[],inputUsd:"0.10",cachedInputUsd:"0.01",cacheStatus:"PRICED",outputUsd:"0.50",
    serviceTier:"default",currency:"USD",unitTokens:1000000,contextProfile:"SHORT_272K",surchargeProfile:"NONE_FOR_REQUEST",boundedRatesVerified:true,
    sourceUrl:"https://developers.openai.com/api/docs/pricing",conditions:"Standard short context synthetic pricing",verifiedAt:today,effectiveFrom:"2026-01-01T00:00:00Z"};
  await assert.rejects(management.approveManualManagedPrice({...base,boundedRatesVerified:false},owner.staff_id),management.ModelInputError);
  await assert.rejects(management.approveManualManagedPrice({...base,surchargeProfile:"UNKNOWN"},owner.staff_id),management.ModelInputError);
  await assert.rejects(management.approveManualManagedPrice({...base,cacheStatus:"UNSUPPORTED",cachedInputUsd:null},owner.staff_id),management.ModelInputError);
  const initial=await management.approveManualManagedPrice(base,owner.staff_id);assert.equal(initial.changed,true);
  let view=(await management.listManagedModels(id)).models[0];
  assert.equal(view.priceApprovalStatus,"APPROVED");
  assert.equal(view.currentPriceVersion,initial.priceVersion);
  assert.equal(view.priceReviewVerified,true);
  await db.transaction(async tx=>{
    await tx.insert(schema.aiModelPriceReviews).values({modelId:id,basePriceVersion:initial.priceVersion,status:"PENDING",reasonCode:"CURRENCY_UNCONFIRMED",reasonDetail:"공식 문서의 통화, 단위 또는 적용 조건을 안전하게 확정하지 못했습니다.",sourceUrl:base.sourceUrl,checkedAt:new Date(),manualConditionsRequired:"synthetic historical review"});
    await tx.update(schema.aiModels).set({priceReviewRequired:1,revision:2}).where(orm.eq(schema.aiModels.modelId,id));
  });
  const [pending]=await direct.query("SELECT review_id,revision FROM ai_model_price_reviews WHERE model_id=? AND status='PENDING'",[id]);
  const approval={...base,revision:2,currentPriceVersion:initial.priceVersion,pendingReviews:pending.map(v=>({reviewId:v.review_id,revision:v.revision})),conditions:"Updated administrator confirmation note",effectiveFrom:now()};
  const snapshot=async()=>JSON.stringify({model:(await direct.query("SELECT current_price_version,price_review_required,revision FROM ai_models WHERE model_id=?",[id]))[0],prices:(await direct.query("SELECT price_version,approval_status FROM ai_model_prices WHERE model_id=? ORDER BY price_version",[id]))[0],reviews:(await direct.query("SELECT review_id,status,revision FROM ai_model_price_reviews WHERE model_id=?",[id]))[0]});
  const before=await snapshot();
  await assert.rejects(management.approveManualManagedPrice({...approval,pendingReviews:[]},owner.staff_id),management.ModelConflict);
  await assert.rejects(management.approveManualManagedPrice(approval,999999999999));
  assert.equal(await snapshot(),before,"audit failure must roll back all state");
  const same=await management.approveManualManagedPrice(approval,owner.staff_id);assert.equal(same.changed,false);assert.equal(same.priceVersion,initial.priceVersion);
  view=(await management.listManagedModels(id)).models[0];assert.equal(view.priceApprovalStatus,"APPROVED");
  const [[manualAudit]]=await direct.query("SELECT description FROM audit_logs WHERE entity_type='AI_MODEL' AND action_type='AI_MODEL_MANUAL_PRICE_APPROVE' AND entity_id=? ORDER BY audit_log_id DESC LIMIT 1",[initial.priceVersion]);
  assert.equal(JSON.parse(manualAudit.description).conditions,"Updated administrator confirmation note");
  const [[review]]=await direct.query("SELECT status,approved_price_version FROM ai_model_price_reviews WHERE model_id=?",[id]);assert.equal(review.status,"SUPERSEDED");assert.equal(review.approved_price_version,initial.priceVersion);
  const [[model]]=await direct.query("SELECT price_review_required,revision,current_price_version FROM ai_models WHERE model_id=?",[id]);assert.equal(model.price_review_required,0);assert.equal(model.revision,3);
  await assert.rejects(management.approveManualManagedPrice(approval,owner.staff_id),management.ModelConflict);
  const changed=await management.approveManualManagedPrice({...base,revision:3,currentPriceVersion:initial.priceVersion,inputUsd:"0.11",effectiveFrom:now()},owner.staff_id);
  assert.equal(changed.changed,true);assert.notEqual(changed.priceVersion,initial.priceVersion);
  const [prices]=await direct.query("SELECT price_version,approval_status FROM ai_model_prices WHERE model_id=? ORDER BY price_version",[id]);
  assert.deepEqual(prices.map(p=>p.approval_status),["RETIRED","APPROVED"]);
  await db.insert(schema.aiModelPriceReviews).values({modelId:id,basePriceVersion:changed.priceVersion,status:"PENDING",reasonCode:"CHARGES_UNCONFIRMED",reasonDetail:"unsupported synthetic cost",sourceUrl:base.sourceUrl,checkedAt:new Date(),manualConditionsRequired:"unresolved charge"});
  await db.update(schema.aiModels).set({priceReviewRequired:1,revision:5}).where(orm.eq(schema.aiModels.modelId,id));
  const [[other]]=await direct.query("SELECT review_id,revision FROM ai_model_price_reviews WHERE model_id=? AND status='PENDING'",[id]);
  await assert.rejects(management.approveManualManagedPrice({...base,revision:5,currentPriceVersion:changed.priceVersion,inputUsd:"0.11",effectiveFrom:now(),pendingReviews:[{reviewId:other.review_id,revision:other.revision}]},owner.staff_id),management.ModelConflict);
  assert.equal((await direct.query("SELECT price_review_required FROM ai_models WHERE model_id=?",[id]))[0][0].price_review_required,1);
  view=(await management.listManagedModels(id)).models[0];assert.equal(view.priceApprovalStatus,"REAPPROVAL_REQUIRED");
  console.log("PASS manual approval: supported profile, review closure, same-price no-op, conflict, audit failure rollback, changed-price history");
} finally {
  if(inserted){await db.transaction(async tx=>{
    await tx.delete(schema.auditLogs).where(orm.and(orm.eq(schema.auditLogs.entityType,"AI_MODEL"),orm.like(schema.auditLogs.description,`%${id}%`)));
    await tx.delete(schema.aiModelPriceReviews).where(orm.eq(schema.aiModelPriceReviews.modelId,id));
    await tx.update(schema.aiModels).set({currentPriceVersion:null}).where(orm.eq(schema.aiModels.modelId,id));
    await tx.delete(schema.aiModelPrices).where(orm.eq(schema.aiModelPrices.modelId,id));
    await tx.delete(schema.aiModels).where(orm.eq(schema.aiModels.modelId,id));
  });
    for(const [name,sql] of [["models","SELECT COUNT(*) n FROM ai_models WHERE model_id=?"],["prices","SELECT COUNT(*) n FROM ai_model_prices WHERE model_id=?"],["reviews","SELECT COUNT(*) n FROM ai_model_price_reviews WHERE model_id=?"],["audit","SELECT COUNT(*) n FROM audit_logs WHERE description LIKE ?"]]){
      const [[row]]=await direct.query(sql,[name==="audit"?`%${id}%`:id]);assert.equal(row.n,0,`${name} cleanup`);
    }
    console.log("PASS independent synthetic model/price/review/audit cleanup");
  }
  await direct.end();await pool.end();
}
