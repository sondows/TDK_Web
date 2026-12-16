import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { createServer } from "node:http";
import { register } from "node:module";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import "next/dist/server/node-environment-baseline.js";
import { createRequestStoreForAPI } from "next/dist/server/async-storage/request-store.js";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external.js";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external.js";
import { NextRequest } from "next/server.js";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const direct = await mysql.createConnection({ host:process.env.DB_HOST, port:Number(process.env.DB_PORT ?? 3306), user:process.env.DB_USER, password:process.env.DB_PASSWORD, database:"TDK_POS_TEST" });
const query = async (sql,args=[]) => (await direct.execute(sql,args))[0];
const tag = `AI2B${randomBytes(6).toString("hex")}`, id = `synthetic-${tag}`, generation = Date.now();
const hash = v => createHash("sha256").update(v).digest("hex"), fixtures = [];
let server, pool, ownerId, discoveryCreated = false;
try {
  assert.equal((await query("SELECT DATABASE() AS db"))[0].db,"TDK_POS_TEST");
  assert.equal((await query("SELECT COUNT(*) n FROM system_settings WHERE setting_key IN ('api_openai_v1_meta','api_openai_v1_connection','api_openai_v1_models')"))[0].n,0,"Existing API settings must not be overwritten");
  assert.equal((await query("SELECT COUNT(*) n FROM ai_model_discovery_snapshots WHERE key_generation=?",[generation]))[0].n,0);
  const settingsBefore = hash(JSON.stringify(await query("SELECT setting_key,setting_value,updated_at,updated_by_staff_id FROM system_settings WHERE setting_key LIKE 'ai_assistant_v1_%' OR setting_key LIKE 'api_openai_v1_%' ORDER BY setting_key")));
  async function person(owner,reauth=true) {
    const staffId = Number((await query("INSERT INTO staff(staff_code,name,role,is_active,admin_enabled,security_password_hash) VALUES (?,?,'MANAGER',1,1,?)",[`${tag}${fixtures.length}`,tag,owner ? "synthetic-hash" : null])).insertId);
    const item = { id:staffId }; fixtures.push(item);
    if (owner) await query("INSERT INTO admin_security_owners(staff_id) VALUES (?)",[staffId]);
    const trust = randomBytes(32).toString("base64url"), token = `admin.${randomBytes(32).toString("base64url")}`;
    item.trust = Number((await query("INSERT INTO program_trust_tokens(program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)",[hash(trust),staffId])).insertId);
    item.session = Number((await query("INSERT INTO staff_sessions(staff_id,trust_token_id,session_token_hash,session_type,status,owner_reauthenticated_at) VALUES (?,?,?,'ADMIN','ACTIVE',?)",[staffId,item.trust,hash(token),reauth ? new Date() : null])).insertId);
    return { id:staffId,cookie:`tdk_admin_session=${token}; tdk_adm_trust_${item.trust}=${trust}` };
  }
  const owner = await person(true), other = await person(true), ordinary = await person(false), noReauth = await person(true,false); ownerId = owner.id;
  register("./qr-promotion-test-loader.mjs",import.meta.url);
  const [route, service, conn] = await Promise.all([import("../src/app/api/admin/ai/models/route.ts"),import("../src/lib/ai-model-management.ts"),import("../src/db/index.ts")]);
  pool = conn.pool;
  server = createServer(async (req,res) => {
    try {
      if (req.socket.remoteAddress !== "127.0.0.1") return res.writeHead(403).end();
      const chunks=[]; for await (const chunk of req) chunks.push(chunk);
      const url=new URL(req.url,`http://${req.headers.host}`), headers=new Headers();
      for (const [k,v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k,v);
      headers.set("x-tdk-verified-https","1");
      const request=new NextRequest(url,{method:req.method,headers,...(req.method === "GET" ? {} : {body:Buffer.concat(chunks).toString("utf8")})});
      const response=await workAsyncStorage.run({route:url.pathname},()=>workUnitAsyncStorage.run(createRequestStoreForAPI(request,url),()=>route[req.method](request)));
      res.writeHead(response.status,Object.fromEntries(response.headers)); res.end(await response.text());
    } catch { res.writeHead(500).end(); }
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  async function call(method,cookie,body,origin=base.replace("http:","https:"), queryString="") {
    const response=await fetch(`${base}/api/admin/ai/models${queryString}`,{method,headers:{...(cookie ? {cookie} : {}),...(method === "GET" ? {} : {origin,"content-type":"application/json"})},
      ...(method === "GET" ? {} : {body:JSON.stringify(body)}),signal:AbortSignal.timeout(10000)});
    return {status:response.status,data:await response.json()};
  }
  assert.equal((await call("GET","")).status,401);
  assert.equal((await call("GET",ordinary.cookie)).status,403);
  assert.equal((await call("GET",noReauth.cookie)).status,428);
  assert.equal((await call("POST",owner.cookie,{action:"register",modelId:id,displayName:"Synthetic"},"https://other.invalid")).status,403);
  assert.equal((await call("POST",owner.cookie,{action:"register",modelId:id,displayName:"Synthetic"})).status,200);
  assert.equal((await call("POST",owner.cookie,{action:"register",modelId:id,displayName:"Synthetic"})).status,409);
  let detail=await call("GET",owner.cookie,null,undefined,`?modelId=${encodeURIComponent(id)}`);
  assert.equal(detail.status,200); assert.deepEqual([detail.data.models[0].enabled,detail.data.models[0].orderEnabled,detail.data.models[0].translationEnabled],[0,0,0]);
  assert.deepEqual(detail.data.discoveredModelIds,[]);
  const basePrice={action:"approvePrice",modelId:id,revision:0,currentPriceVersion:null,pendingReviews:[],currency:"USD",unitTokens:1000000,contextProfile:"SHORT_272K",surchargeProfile:"NONE_FOR_REQUEST",inputUsd:"0.10",cachedInputUsd:"0.01",cacheStatus:"PRICED",outputUsd:"0.50",
    serviceTier:"default",conditions:"Synthetic confirmed standard conditions",sourceUrl:"https://developers.openai.com/api/docs/pricing",verifiedAt:"2026-01-01",effectiveFrom:"2026-01-01T00:00:00Z",boundedRatesVerified:true};
  assert.equal((await call("POST",owner.cookie,{...basePrice,inputUsd:"-1"})).status,400);
  assert.equal((await call("POST",owner.cookie,{...basePrice,cacheStatus:"UNKNOWN",cachedInputUsd:null})).status,400);
  assert.equal((await call("POST",ordinary.cookie,basePrice)).status,403);
  assert.equal((await call("POST",noReauth.cookie,basePrice)).status,428);
  assert.equal((await call("POST",owner.cookie,{action:"lookupOfficialPrices"})).status,400);
  assert.equal((await call("POST",owner.cookie,{action:"seedReviewed"})).status,400);
  const firstApproval=await call("POST",owner.cookie,basePrice);assert.equal(firstApproval.status,200);
  const update={action:"update",modelId:id,revision:1,displayName:"Synthetic revised",notes:"test",textVerified:true,textSource:"https://developers.openai.com/api/docs/models",textVerifiedAt:"2026-01-01",shutdownAt:null,enabled:true,orderEnabled:true,translationEnabled:false};
  assert.equal((await call("POST",owner.cookie,update)).status,400,"model not accessible must remain blocked");
  const checkedAt=new Date(); checkedAt.setMilliseconds(0);
  const checkedAtUtc=checkedAt.toISOString().slice(0,19).replace("T"," ");
  const meta=JSON.stringify({enabled:false,suffix:"test",parts:1,revision:0,keyGeneration:generation});
  const connection=JSON.stringify({generation,status:"OK",checkedAt:checkedAt.toISOString(),durationMs:1,staffId:owner.id});
  await query("INSERT INTO system_settings(setting_key,setting_value,updated_by_staff_id) VALUES ('api_openai_v1_meta',?,?),('api_openai_v1_connection',?,?)",[meta,owner.id,connection,owner.id]);
  await query("INSERT INTO ai_model_discovery_snapshots(key_generation,checked_at,status) VALUES (?,?,'OK')",[generation,checkedAtUtc]); discoveryCreated=true;
  await query("INSERT INTO ai_model_discoveries(key_generation,model_id,checked_at) VALUES (?,?,?)",[generation,id,checkedAtUtc]);
  const otherDiscovery=`other-family-${tag}`;
  await query("INSERT INTO ai_model_discoveries(key_generation,model_id,checked_at) VALUES (?,?,?)",[generation,otherDiscovery,checkedAtUtc]);
  detail=await call("GET",owner.cookie,null,undefined,`?modelId=${encodeURIComponent(id)}`);
  assert.deepEqual(new Set(detail.data.discoveredModelIds),new Set([id,otherDiscovery]));
  assert.equal((await call("POST",owner.cookie,update)).status,200);
  const concurrent=await Promise.all([owner,other].map((p,i)=>call("POST",p.cookie,{...basePrice,revision:2,currentPriceVersion:firstApproval.data.priceVersion,inputUsd:i ? "0.20" : "0.30",effectiveFrom:i ? "2026-02-01T00:00:00Z" : "2026-03-01T00:00:00Z"})));
  assert.deepEqual(concurrent.map(x=>x.status).sort(),[200,409]);
  detail=await call("GET",owner.cookie,null,undefined,`?modelId=${encodeURIComponent(id)}`);
  assert.equal(detail.data.models[0].prices.length,2); assert.equal(detail.data.models[0].callable,false);
  assert.equal(detail.data.models[0].prices.filter(p=>p.approvalStatus === "APPROVED").length,1);
  assert.equal((await query("SELECT COUNT(*) n FROM staff WHERE staff_id=0"))[0].n,0);
  await assert.rejects(service.approveManualManagedPrice({...basePrice,revision:3,currentPriceVersion:detail.data.models[0].currentPriceVersion,effectiveFrom:"2026-11-01T00:00:00Z"},0));
  detail=await call("GET",owner.cookie,null,undefined,`?modelId=${encodeURIComponent(id)}`);
  assert.equal(detail.data.models[0].revision,3); assert.equal(detail.data.models[0].prices.length,2);
  assert.equal(detail.data.models[0].prices.filter(p=>p.approvalStatus === "APPROVED").length,1);
  assert.equal((await call("POST",owner.cookie,{...basePrice,revision:3,currentPriceVersion:detail.data.models[0].currentPriceVersion,inputUsd:"0.90",effectiveFrom:"2025-01-01T00:00:00Z"})).status,400);
  assert.equal((await call("POST",owner.cookie,{...update,revision:3,orderEnabled:false,translationEnabled:true})).status,200);
  detail=await call("GET",owner.cookie,null,undefined,`?modelId=${encodeURIComponent(id)}`);
  assert.deepEqual([detail.data.models[0].orderEnabled,detail.data.models[0].translationEnabled],[0,1]);
  await query("UPDATE system_settings SET setting_value=? WHERE setting_key='api_openai_v1_connection' AND updated_by_staff_id=?",[JSON.stringify({generation,status:"AUTH_FAILED",checkedAt:checkedAt.toISOString(),durationMs:1,staffId:owner.id}),owner.id]);
  assert.equal((await call("POST",owner.cookie,{...update,revision:4,orderEnabled:true,translationEnabled:true})).status,400);
  assert.equal((await call("POST",owner.cookie,{...update,revision:4,enabled:false,orderEnabled:false,translationEnabled:false})).status,200);
  detail=await call("GET",owner.cookie,null,undefined,`?modelId=${encodeURIComponent(id)}`); assert.equal(detail.data.models[0].prices.length,2);
  const lastVersion=detail.data.models[0].currentPriceVersion;
  const revisions=await Promise.all([owner,other].map((p,i)=>call("POST",p.cookie,{...update,revision:5,displayName:`Synthetic concurrent ${i}`,enabled:false,orderEnabled:false,translationEnabled:false})));
  assert.deepEqual(revisions.map(x=>x.status).sort(),[200,409]);
  assert.equal((await call("POST",owner.cookie,{...basePrice,revision:5,currentPriceVersion:lastVersion,inputUsd:"0.40",effectiveFrom:"2026-04-01T00:00:00Z"})).status,409);
  assert.equal((await call("POST",owner.cookie,{...basePrice,revision:6,currentPriceVersion:firstApproval.data.priceVersion,inputUsd:"0.40",effectiveFrom:"2026-04-01T00:00:00Z"})).status,409);
  detail=await call("GET",owner.cookie,null,undefined,`?modelId=${encodeURIComponent(id)}`);
  assert.equal(detail.data.models[0].revision,6); assert.equal(detail.data.models[0].currentPriceVersion,lastVersion); assert.equal(detail.data.models[0].prices.length,2);
  assert.ok((await query("SELECT COUNT(*) n FROM audit_logs WHERE entity_type='AI_MODEL' AND staff_id IN (?,?)",[owner.id,other.id]))[0].n >= 4);
  console.log("PASS owner HTTP bridge: auth, CSRF, registration, prices, independent flags, concurrent revision and rollback");
  await query("DELETE FROM ai_model_discoveries WHERE key_generation=?",[generation]);
  await query("DELETE FROM ai_model_discovery_snapshots WHERE key_generation=?",[generation]); discoveryCreated=false;
  await query("DELETE FROM system_settings WHERE setting_key IN ('api_openai_v1_meta','api_openai_v1_connection') AND updated_by_staff_id=?",[owner.id]);
  assert.equal(hash(JSON.stringify(await query("SELECT setting_key,setting_value,updated_at,updated_by_staff_id FROM system_settings WHERE setting_key LIKE 'ai_assistant_v1_%' OR setting_key LIKE 'api_openai_v1_%' ORDER BY setting_key"))),settingsBefore);
} finally {
  if (server) await new Promise(resolve=>server.close(resolve));
  if (pool) await pool.end();
  if (discoveryCreated) { await query("DELETE FROM ai_model_discoveries WHERE key_generation=?",[generation]); await query("DELETE FROM ai_model_discovery_snapshots WHERE key_generation=?",[generation]); }
  if (ownerId) {
    await query("DELETE FROM system_settings WHERE setting_key IN ('api_openai_v1_meta','api_openai_v1_connection') AND updated_by_staff_id=?",[ownerId]);
    await query("UPDATE ai_models SET current_price_version=NULL WHERE model_id=? AND created_by_staff_id=?",[id,ownerId]);
    await query("DELETE FROM ai_model_prices WHERE model_id=?",[id]);
    await query("DELETE FROM ai_models WHERE model_id=? AND created_by_staff_id=?",[id,ownerId]);
  }
  for (const item of fixtures) {
    await query("DELETE FROM audit_logs WHERE staff_id=? AND entity_type='AI_MODEL'",[item.id]);
    if (item.session) await query("DELETE FROM staff_sessions WHERE staff_session_id=? AND staff_id=?",[item.session,item.id]);
    if (item.trust) await query("DELETE FROM program_trust_tokens WHERE token_id=? AND enrolled_by_staff_id=?",[item.trust,item.id]);
    await query("DELETE FROM admin_security_owners WHERE staff_id=?",[item.id]);
    await query("DELETE FROM staff WHERE staff_id=? AND name=?",[item.id,tag]);
  }
  const remaining = {
    models:(await query("SELECT COUNT(*) n FROM ai_models WHERE model_id=?",[id]))[0].n,
    prices:(await query("SELECT COUNT(*) n FROM ai_model_prices WHERE model_id=?",[id]))[0].n,
    staff:(await query("SELECT COUNT(*) n FROM staff WHERE name=?",[tag]))[0].n,
    discoveries:(await query("SELECT COUNT(*) n FROM ai_model_discoveries WHERE key_generation=?",[generation]))[0].n,
    snapshots:(await query("SELECT COUNT(*) n FROM ai_model_discovery_snapshots WHERE key_generation=?",[generation]))[0].n,
    audit:fixtures.length ? (await query(`SELECT COUNT(*) n FROM audit_logs WHERE entity_type='AI_MODEL' AND staff_id IN (${fixtures.map(()=>"?").join(",")})`,fixtures.map(item=>item.id)))[0].n : 0,
  };
  assert.deepEqual(Object.values(remaining), [0,0,0,0,0,0], "Synthetic rows must be absent after cleanup");
  console.log("PASS direct synthetic cleanup verification", JSON.stringify(remaining));
  console.log("TEST synthetic cleanup",JSON.stringify({tag,staffIds:fixtures.map(x=>x.id),modelId:id,generation}));
  await direct.end();
}
