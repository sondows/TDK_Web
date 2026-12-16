import assert from "node:assert/strict";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import {withPromotionChrome} from "./promotion-admin-browser.mjs";
dotenv.config({path:".env.local",quiet:true}); assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const base=new URL(process.argv.includes("--isolated")?"http://127.0.0.1:3017":"http://127.0.0.1:3000");
const db=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",connectTimeout:5000});
const tag=`ODF_${randomUUID().replaceAll("-","").slice(0,16)}`;
let staffId,trustId,sessionId,categoryId,menuId; const groups=[];
try {
 const [[identity]]=await db.query("SELECT DATABASE() AS name"); assert.equal(identity.name,"TDK_POS_TEST");
 const status=await (await fetch(new URL("/api/db-test",base))).json();assert.equal(status.result[0].database_name,"TDK_POS_TEST");
 let [r]=await db.execute("INSERT INTO staff (staff_code,name,role,is_active,admin_enabled) VALUES (?,?,'OWNER',1,1)",[tag,tag]);staffId=Number(r.insertId);
 const trust=randomBytes(32).toString("base64url"),token=`admin.${randomBytes(32).toString("base64url")}`,hash=x=>createHash("sha256").update(x).digest("hex");
 [r]=await db.execute("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)",[hash(trust),staffId]);trustId=Number(r.insertId);
 [r]=await db.execute("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'ADMIN','ACTIVE')",[staffId,trustId,hash(token)]);sessionId=Number(r.insertId);
 const cookie=`tdk_admin_session=${token}; tdk_adm_trust_${trustId}=${trust}`;
 [r]=await db.execute("INSERT INTO menu_categories (pos_name,is_active) VALUES (?,1)",[tag]);categoryId=Number(r.insertId);
 [r]=await db.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,1000,0,0)",[tag,tag,categoryId]);menuId=Number(r.insertId);
 for(const suffix of ["linked","free"]) {
  [r]=await db.execute("INSERT INTO modifier_groups (management_name,pos_name,min_select,max_select,is_required,is_active) VALUES (?,?,1,1,1,1)",[`${tag} ${suffix}`,`${tag} ${suffix}`]);const id=Number(r.insertId);groups.push(id);
  for(const name of ["A","B"])await db.execute("INSERT INTO modifier_options (modifier_group_id,pos_name,qr_description,kitchen_description,price_delta,is_active) VALUES (?,?,?,'조리 보존',0,1)",[id,name,""]);
 }
 await db.execute("INSERT INTO menu_modifier_groups (menu_id,modifier_group_id) VALUES (?,?)",[menuId,groups[0]]);
 await withPromotionChrome({base,cookie},async({navigate,wait,evaluate,button,click})=>{
  await navigate("/tdkadm/menus/options"); await wait(`document.body.innerText.includes(${JSON.stringify(tag)})`,"option list");
  const pick=suffix=>`[...document.querySelectorAll('aside button')].find(b=>b.textContent.includes(${JSON.stringify(tag)}+' '+${JSON.stringify(suffix)}))`;
  await wait(`(() => { if (${button("옵션 삭제")}) return true; const item=${pick("linked")}; if (item) item.click(); return false; })()`,"editor hydrated");
  assert.equal(await evaluate(`!!(${button("옵션 복제")})`),false);
  await click(button("옵션 삭제")); await wait(`document.body.innerText.includes('연결된 메뉴가 있습니다. 메뉴에서 옵션 연결을 해제한 후 삭제해 주세요.')`,"linked option blocked");
  assert.equal(await evaluate(`!!document.querySelector('[role=dialog]')`),false);
  await click(pick("free")); await click(button("옵션 삭제"));
  await wait(`!!document.querySelector('[role=dialog]')`,"confirmation dialog");
  const dialog=await evaluate(`document.querySelector('[role=dialog]').innerText`);
  assert.match(dialog,/선택한 옵션을 삭제하시겠습니까\?/);assert.ok(dialog.includes(`${tag} free`));assert.match(dialog,/연결 메뉴: 0개/);
  await click(button("취소","document.querySelector('[role=dialog]')"));assert.equal(await evaluate(`!!document.querySelector('[role=dialog]')`),false);
  await click(button("옵션 삭제"));await click(button("삭제","document.querySelector('[role=dialog]')"));
  await wait(`document.body.innerText.includes('옵션을 삭제했습니다.')`,"deletion completed");
  await wait(`!(${pick("free")})`,"deleted option removed from list");
 });
 const [[deleted]]=await db.execute("SELECT is_active,deleted_at FROM modifier_groups WHERE modifier_group_id=?",[groups[1]]);assert.equal(deleted.is_active,0);assert.ok(deleted.deleted_at);
 const [options]=await db.execute("SELECT kitchen_description FROM modifier_options WHERE modifier_group_id=?",[groups[1]]);assert.equal(options.length,2);assert.ok(options.every(x=>x.kitchen_description==="조리 보존"));
 console.log("TEST DB real Chrome: no clone button, linked deletion blocked, dialog/cancel/delete/list refresh, option kitchen data preserved: PASS");
} finally {
 if(menuId) await db.execute("DELETE FROM menu_modifier_groups WHERE menu_id=?",[menuId]);
 for(const id of groups) {await db.execute("DELETE FROM modifier_options WHERE modifier_group_id=?",[id]);await db.execute("DELETE FROM modifier_groups WHERE modifier_group_id=? AND management_name IN (?,?)",[id,`${tag} linked`,`${tag} free`]);}
 if(menuId)await db.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?",[menuId,tag]);
 if(categoryId)await db.execute("DELETE FROM menu_categories WHERE category_id=? AND pos_name=?",[categoryId,tag]);
 if(sessionId)await db.execute("DELETE FROM staff_sessions WHERE staff_session_id=? AND staff_id=?",[sessionId,staffId]);
 if(trustId)await db.execute("DELETE FROM program_trust_tokens WHERE token_id=? AND enrolled_by_staff_id=?",[trustId,staffId]);
 if(staffId)await db.execute("DELETE FROM audit_logs WHERE staff_id=?",[staffId]);
 if(staffId)await db.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?",[staffId,tag]);
 const [[left]]=await db.execute("SELECT (SELECT COUNT(*) FROM staff WHERE staff_code=?) AS staff,(SELECT COUNT(*) FROM modifier_groups WHERE management_name IN (?,?)) AS groupsLeft,(SELECT COUNT(*) FROM menus WHERE menu_code=?) AS menusLeft",[tag,`${tag} linked`,`${tag} free`,tag]);assert.ok(Object.values(left).every(x=>Number(x)===0));
 await db.end();
}
