import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
assert.notEqual(process.env.AI_ASSISTANT_PAID_TEST_ENABLED,"true");
const base = new URL("http://localhost:3000");
const health = await (await fetch(new URL("/api/db-test",base),{signal:AbortSignal.timeout(10000)})).json();
assert.equal(health.result[0].database_name,"TDK_POS_TEST");
const db = await mysql.createConnection({
  host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER,
  password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",connectTimeout:5000,
});
const hash = value => createHash("sha256").update(value).digest("hex");
const tag = `S4UI${randomBytes(6).toString("hex")}`;
const tables = ["staff","staff_sessions","program_trust_tokens","admin_security_owners","system_settings","ai_models","ai_model_prices",
  "ai_usage_requests","ai_assistant_policy","ai_access_question_counts","audit_logs","ai_cost_reservations","ai_dispatch_requests"];
async function snapshot() {
  const result={};
  for (const table of tables) {
    const [rows]=await db.query(`SELECT * FROM \`${table}\``);
    result[table]=hash(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort()));
  }
  return result;
}
let staffId,trustId,sessionId,before;
try {
  assert.equal((await db.query("SELECT DATABASE() name"))[0][0].name,"TDK_POS_TEST");
  before=await snapshot();
  [{insertId:staffId}]=await db.execute("INSERT INTO staff(staff_code,name,role,is_active,admin_enabled,security_password_hash) VALUES (?,?,'MANAGER',1,1,'synthetic')",[tag,tag]);
  await db.execute("INSERT INTO admin_security_owners(staff_id) VALUES (?)",[staffId]);
  const trust=randomBytes(32).toString("base64url"), session=`admin.${randomBytes(32).toString("base64url")}`;
  [{insertId:trustId}]=await db.execute("INSERT INTO program_trust_tokens(program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)",[hash(trust),staffId]);
  [{insertId:sessionId}]=await db.execute("INSERT INTO staff_sessions(staff_id,trust_token_id,session_token_hash,session_type,status,owner_reauthenticated_at) VALUES (?,?,?,'ADMIN','ACTIVE',CURRENT_TIMESTAMP)",[staffId,trustId,hash(session)]);
  const cookie=`tdk_admin_session=${session}; tdk_adm_trust_${trustId}=${trust}`;
  const [settings,policy,usage]=await Promise.all(["/api/admin/ai/settings","/api/admin/ai/assistant-policy","/api/admin/ai/costs?view=usage"].map(async path=>{
    const response=await fetch(new URL(path,base),{headers:{cookie},cache:"no-store",signal:AbortSignal.timeout(20000)});
    assert.equal(response.status,200,path);return response.json();
  }));
  assert.equal(settings.paidModelTestEnabled,false);
  assert.equal(policy.enforcement,"NOT_ENFORCED");
  assert.equal(usage.success,true);
  await withPromotionChrome({base,cookie,viewport:{width:1440,height:1000,deviceScaleFactor:1,mobile:false},commandTimeoutMs:30000},
    async ({navigate,evaluate,wait,button,click,setViewport})=>{
      await navigate("/tdkadm/ai/settings");
      await wait(`document.body.innerText.includes("마지막 정상 조회") && document.body.innerText.includes("기본 역할로 복원") && document.body.innerText.includes("관리자 유료 모델 테스트가 승인되지 않았습니다.")`,"AI settings loaded");
      await evaluate(`(() => {
        window.__usageReads=0; window.__failUsage=false; window.__writes=0;
        window.__s4Errors=[];
        window.addEventListener("error",event=>window.__s4Errors.push(String(event.message)));
        window.addEventListener("unhandledrejection",event=>window.__s4Errors.push(String(event.reason)));
        const originalFetch=window.fetch.bind(window);
        window.fetch=(input, options)=> {
          if(options?.method && options.method!=="GET"){
            window.__writes++;
            window.__lastWrite=JSON.parse(options.body);
            return Promise.resolve(new Response('{"success":false}',{status:503,headers:{"Content-Type":"application/json"}}));
          }
          const url=new URL(typeof input==="string"?input:input.url,location.href);
          if(url.pathname==="/api/admin/ai/costs" && url.searchParams.get("view")==="usage"){
            window.__usageReads++;
            if(window.__failUsage){window.__failUsage=false;return Promise.resolve(new Response('{"success":false}',{status:503,headers:{"Content-Type":"application/json"}}));}
          }
          return originalFetch(input,options);
        };
      })()`);
      const headings=await evaluate(`[...document.querySelectorAll("legend,h2")].map(e=>e.textContent.trim())`);
      const expected=["사용 모델 설정","질문 횟수 제한","AI 응답 제한","AI 역할 설정","AI 사용량 및 비용","AI 모델 테스트"];
      assert.deepEqual(headings.filter(h=>expected.includes(h)),expected);
      const menu=await evaluate(`[...document.querySelectorAll('a[href="/tdkadm/ai/models"],a[href="/tdkadm/ai/settings"]')].map(a=>a.textContent.trim())`);
      assert.ok(menu.indexOf("AI 모델 관리")<menu.indexOf("AI 기본 설정"));
      const pc=await evaluate(`(() => {const find=t=>[...document.querySelectorAll("h2")].find(e=>e.textContent.trim()===t).closest("section").getBoundingClientRect();const a=find("질문 횟수 제한"),b=find("AI 응답 제한");return {a:a.x,b:b.x,ay:a.y,by:b.y};})()`);
      assert.ok(pc.b>pc.a && Math.abs(pc.ay-pc.by)<5,"PC cards must be side by side");
      assert.equal(await evaluate(`document.querySelector('select[aria-label="QR AI 도우미 모델"]').value`),settings.settings.orderModel??"");
      assert.equal(await evaluate(`document.querySelector('select[aria-label="QR AI 추론 수준"]').value`),settings.settings.orderReasoningEffort);
      assert.equal(await evaluate(`[...document.querySelectorAll('textarea')].find(e=>e.closest('label').textContent.includes('고객용 AI 역할')).value`),policy.policy.customerRole);
      assert.equal(await evaluate(`[...document.querySelectorAll('textarea')].find(e=>e.closest('label').textContent.includes('직원용 AI 역할')).value`),policy.policy.staffRole);
      const reads=await evaluate("window.__usageReads");
      // Draft edits are real browser interactions, but shared settings stay untouched.
      const draft=await evaluate(`(() => {const s=[...document.querySelectorAll("h2")].find(e=>e.textContent==="질문 횟수 제한").closest("section");const count=s.querySelector('input[type=number]');const check=s.querySelector('input[type=checkbox]');const value=count.value;const checked=check.checked;check.click();return {value:count.value,checked:check.checked,previous:value,previousChecked:checked};})()`);
      assert.equal(draft.value,draft.previous); assert.notEqual(draft.checked,draft.previousChecked);
      assert.equal(await evaluate("window.__usageReads"),reads);
      // Simulate a failed policy save in the actual UI; the real SQL save and
      // rollback are covered by the TEST DB integration script.
      await click(button("질문 제한 저장"));
      await wait(`document.body.innerText.includes("설정을 저장하지 못했습니다.")`,"policy save failure");
      assert.equal(await evaluate("window.__writes"),1);
      assert.equal(await evaluate("window.__lastWrite.preserveOutputLimit"),true);
      assert.equal(await evaluate("window.__lastWrite.policy.tableUnlimited"),draft.checked);
      assert.equal(await evaluate(`[...document.querySelectorAll("h2")].find(e=>e.textContent==="질문 횟수 제한").closest("section").querySelector('input[type=checkbox]').checked`),draft.checked);
      assert.equal(await evaluate("window.__usageReads"),reads);
      assert.equal(await evaluate(`[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==="저장된 모델 연결 테스트").disabled`),true);
      await click(button("사용량 새로고침"));
      await wait(`[...document.querySelectorAll("button")].some(e=>e.textContent.trim()==="사용량 새로고침"&&!e.disabled)`,"manual refresh");
      assert.equal(await evaluate("window.__usageReads"),reads+1,"manual refresh must perform exactly one usage read");
      await evaluate("window.__failUsage=true");
      await click(button("사용량 새로고침"));
      await wait(`document.body.innerText.includes("마지막 정상 조회 결과를 표시합니다.")`,"refresh failure");
      assert.ok(await evaluate(`document.body.innerText.includes("오늘") && document.body.innerText.includes("이번 달")`));
      await setViewport({width:390,height:844,deviceScaleFactor:1,mobile:true});
      await wait(`innerWidth===390 || document.documentElement.clientWidth===390`,"mobile viewport");
      const mobile=await evaluate(`(() => {const find=t=>[...document.querySelectorAll("h2")].find(e=>e.textContent.trim()===t).closest("section");const a=find("질문 횟수 제한"),b=find("AI 응답 제한");const r=a.getBoundingClientRect(),s=b.getBoundingClientRect();return {a:r.x,b:s.x,ay:r.y,by:s.y,overflow:[a,b,find("AI 사용량 및 비용"),find("AI 모델 테스트")].some(e=>e.scrollWidth>e.clientWidth+2),viewport:document.documentElement.clientWidth,documentWidth:document.documentElement.scrollWidth};})()`);
      assert.ok(Math.abs(mobile.a-mobile.b)<5 && mobile.by>mobile.ay,"mobile cards must stack");
      assert.equal(mobile.overflow,false);
      assert.ok(mobile.documentWidth<=mobile.viewport+2,JSON.stringify(mobile));
      assert.equal(await evaluate("window.__writes"),1);
      assert.deepEqual(await evaluate("window.__s4Errors"),[]);
      console.log("PASS existing authenticated ADM desktop/mobile, settings sections, policy fields, refresh failure retention, disabled model test");
    });
} finally {
  try {
    if(sessionId)await db.execute("DELETE FROM staff_sessions WHERE staff_session_id=?",[sessionId]);
    if(trustId)await db.execute("DELETE FROM program_trust_tokens WHERE token_id=?",[trustId]);
    if(staffId){
      await db.execute("DELETE FROM admin_security_owners WHERE staff_id=?",[staffId]);
      await db.execute("DELETE FROM staff WHERE staff_id=?",[staffId]);
    }
    if(before){assert.deepEqual(await snapshot(),before);console.log("PASS browser fixture cleanup; 13 protected hashes equal");}
  } finally {await db.end();}
}
