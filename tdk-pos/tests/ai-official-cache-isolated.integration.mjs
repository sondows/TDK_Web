import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const options={host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST"};
const direct=await mysql.createConnection({...options,dateStrings:true}),pool=mysql.createPool({...options,connectionLimit:1});
const tables=["system_settings","ai_models","ai_model_prices","audit_logs","ai_cost_reservations","ai_dispatch_requests"];
async function hashes(){const result={};for(const table of tables){const [rows]=await direct.query(`SELECT * FROM \`${table}\``);result[table]=createHash("sha256").update(JSON.stringify(rows.map(JSON.stringify).sort())).digest("hex");}return result;}
let before;
try{
  assert.equal((await direct.query("SELECT DATABASE() name"))[0][0].name,"TDK_POS_TEST");before=await hashes();
  const connection=await pool.getConnection();for(const table of ["system_settings","ai_models","ai_model_prices","ai_model_price_reviews","audit_logs"]){await connection.query(`CREATE TEMPORARY TABLE \`tmp_${table}\` LIKE \`${table}\``);await connection.query(`ALTER TABLE \`tmp_${table}\` RENAME TO \`${table}\``);}connection.release();globalThis.__tdkonMysqlPool=pool;
  const cache=await import("../src/lib/ai-official-lookup-cache.ts"), p=await import("../src/lib/openai-standard-pricing.ts"),m=await import("../src/lib/openai-text-catalog.ts");
  const date1="2026-12-20T00:00:00.000Z",date2="2026-12-21T00:00:00.000Z";
  const models={source:m.OPENAI_TEXT_CATALOG_URL,checkedAt:date1,data:[{modelId:"gpt-6-luna",name:"Luna"},{modelId:"gpt-5.6-luna",name:"Old"}]};
  const prices={source:p.OPENAI_STANDARD_PRICING_URL,checkedAt:date1,data:[{modelId:"gpt-6-luna",inputUsd:"0.1",cachedInputUsd:"0.01",outputUsd:"0.5",cacheStatus:"PRICED"}]};
  assert.deepEqual(await cache.getOfficialLookupCache(),{models:null,prices:null,attempt:null});
  const initial=await cache.saveOfficialLookupCache({models,prices,attempt:{attemptedAt:date1,modelStatus:"OK",priceStatus:"OK"}},1);
  assert.deepEqual(initial.models,models);assert.deepEqual(initial.prices,prices);assert.equal(initial.attempt.reviewStatus,"OK");
  const refreshed={...models,checkedAt:date2,data:[...models.data,...Array.from({length:20},(_,i)=>({modelId:`gpt-9-${i}`,name:`Synthetic ${i}`}))]};
  const partial=await cache.saveOfficialLookupCache({models:refreshed,prices:null,attempt:{attemptedAt:date2,modelStatus:"OK",priceStatus:"FAILED"}},1);
  assert.deepEqual(partial.models,refreshed);assert.deepEqual(partial.prices,prices);assert.equal(partial.attempt.priceStatus,"FAILED");
  const failed=await cache.saveOfficialLookupCache({models:null,prices:null,attempt:{attemptedAt:date2,modelStatus:"FAILED",priceStatus:"FAILED"}},1);
  assert.deepEqual(failed.models,refreshed);assert.deepEqual(failed.prices,prices);assert.equal(failed.attempt.attemptedAt,date2);
  assert.equal(failed.models.data.length,22);
  await assert.rejects(cache.saveOfficialLookupCache({models:{...models,data:[]},prices,attempt:{attemptedAt:date2,modelStatus:"OK",priceStatus:"OK"}},1),/OFFICIAL_CACHE_INVALID/);
  await assert.rejects(cache.saveOfficialLookupCache({models:null,prices:{...prices,data:[{...prices.data[0],inputUsd:"-1"}]},attempt:{attemptedAt:date2,modelStatus:"FAILED",priceStatus:"OK"}},1),/OFFICIAL_CACHE_INVALID/);
  assert.deepEqual(await cache.getOfficialLookupCache(),failed);
  const again=await import("../src/lib/ai-official-lookup-cache.ts?fresh=1");assert.deepEqual(await again.getOfficialLookupCache(),failed);
  const nextPrices={...prices,checkedAt:date2,data:[...prices.data,{modelId:"gpt-5.6-luna",inputUsd:"0.2",cachedInputUsd:null,outputUsd:"1.2",cacheStatus:"UNKNOWN"}]};
  const priceOnly=await cache.saveOfficialLookupCache({models:null,prices:nextPrices,attempt:{attemptedAt:date2,modelStatus:"FAILED",priceStatus:"OK"}},1);
  assert.deepEqual(priceOnly.models,refreshed);assert.deepEqual(priceOnly.prices,nextPrices);
  assert.equal((await cache.getOfficialLookupCache()).attempt.reviewStatus,"NOT_CHECKED");
  const lockName=`tdkon_cache_test_${process.pid}`;
  try{
    assert.equal(Number((await direct.query("SELECT GET_LOCK(?,0) AS acquired",[lockName]))[0][0].acquired),1);
    assert.equal(Number((await pool.query("SELECT GET_LOCK(?,0) AS acquired",[lockName]))[0][0].acquired),0);
    await direct.query("SELECT RELEASE_LOCK(?)",[lockName]);
    assert.equal(Number((await pool.query("SELECT GET_LOCK(?,0) AS acquired",[lockName]))[0][0].acquired),1);
    await pool.query("SELECT RELEASE_LOCK(?)",[lockName]);
  }finally{await direct.query("SELECT RELEASE_LOCK(?)",[lockName]);}
  console.log("PASS persistent-source cache: independent success/failure, fresh module restore, invalid rollback");
}finally{await pool.end();delete globalThis.__tdkonMysqlPool;if(before){assert.deepEqual(await hashes(),before);console.log("PASS protected TEST DB hashes unchanged");}await direct.end();}
