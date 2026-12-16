import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { withPromotionChrome } from "./promotion-admin-browser.mjs";
dotenv.config({path:".env.local",quiet:true});
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const base = new URL(process.argv.includes("--isolated") ? "http://127.0.0.1:3017" : "http://127.0.0.1:3000");
const db = await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",connectTimeout:5000});
const tag = `OA4_${randomUUID().replaceAll("-","").slice(0,16)}`;
let staffId,trustId,sessionId,categoryId; const menuIds=[],groupIds=[];
const request = async (path,{method="GET",body,cookie}={}) => {
  const response = await fetch(new URL(path,base),{method,headers:{origin:base.origin,...(body?{"content-type":"application/json"}:{}),...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
  return {response,data:await response.json()};
};
try {
  const [[identity]]=await db.query("SELECT DATABASE() AS name"); assert.equal(identity.name,"TDK_POS_TEST");
  const server=await (await fetch(new URL("/api/db-test",base))).json(); assert.equal(server.result[0].database_name,"TDK_POS_TEST");
  let result; [result]=await db.execute("INSERT INTO staff (staff_code,name,role,is_active,admin_enabled) VALUES (?,?,'OWNER',1,1)",[tag,tag]); staffId=Number(result.insertId);
  const trust=randomBytes(32).toString("base64url"),token=`admin.${randomBytes(32).toString("base64url")}`,hash=value=>createHash("sha256").update(value).digest("hex");
  [result]=await db.execute("INSERT INTO program_trust_tokens (program,token_hash,enrolled_by_staff_id) VALUES ('ADM',?,?)",[hash(trust),staffId]); trustId=Number(result.insertId);
  [result]=await db.execute("INSERT INTO staff_sessions (staff_id,trust_token_id,session_token_hash,session_type,status) VALUES (?,?,?,'ADMIN','ACTIVE')",[staffId,trustId,hash(token)]); sessionId=Number(result.insertId);
  const cookie=`tdk_admin_session=${token}; tdk_adm_trust_${trustId}=${trust}`;
  assert.equal((await request("/api/admin/common-options")).response.status,403);
  [result]=await db.execute("INSERT INTO menu_categories (pos_name,is_active) VALUES (?,1)",[tag]); categoryId=Number(result.insertId);
  for(const suffix of ["A","B"]){[result]=await db.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,1000,1,1)",[`${tag}${suffix}`,`${tag}${suffix}`,categoryId]);menuIds.push(Number(result.insertId));}
  const draft={id:null,expectedHash:null,managementName:tag,title:"면 익힘 선택",active:true,defaultIndex:0,
    options:[{id:null,name:"꼬들",qrDescription:"짧게",kitchenDescription:"조리 1"},{id:null,name:"보통",qrDescription:"",kitchenDescription:"조리 2"}]};
  const create=await request("/api/admin/common-options",{method:"POST",body:draft,cookie}); assert.equal(create.response.status,200,JSON.stringify(create.data));groupIds.push(create.data.id);
  const clone=await request("/api/admin/common-options",{method:"POST",body:{...draft,managementName:`${tag} copy`},cookie});assert.equal(clone.response.status,200,JSON.stringify(clone.data));groupIds.push(clone.data.id);
  let list=await request("/api/admin/common-options",{cookie});assert.equal(list.response.status,200);let entry=list.data.options.find(option=>option.id===groupIds[0]);
  assert.ok(entry);assert.equal(entry.options.length,2);
  for(const [index,menuId] of menuIds.entries()){
    const optionConfig={enabled:true,groupId:entry.id,optionIds:entry.options.map(option=>option.id),title:entry.title,buttons:entry.options.map(option=>option.name),qrDescriptions:entry.options.map(option=>option.qrDescription),defaultIndex:index};
    const updated=await request(`/api/admin/menus/${menuId}`,{method:"PATCH",cookie,body:{name:`${tag}${index?"B":"A"}`,price:1000,categoryId,isActive:true,components:[],optionConfig}});
    assert.equal(updated.response.status,200,JSON.stringify(updated.data));
  }
  const [links]=await db.execute("SELECT menu_id,pos_choice_default_option_id FROM menu_modifier_groups WHERE modifier_group_id=? ORDER BY menu_id",[entry.id]);
  assert.deepEqual(links.map(row=>Number(row.pos_choice_default_option_id)),entry.options.map(option=>option.id));
  const edit={...draft,id:entry.id,expectedHash:entry.expectedHash,options:entry.options.map(option=>({id:option.id,name:option.name,qrDescription:option.qrDescription,kitchenDescription:option.kitchenDescription}))};
  edit.options[0].kitchenDescription="새 조리";
  const saved=await request("/api/admin/common-options",{method:"POST",body:edit,cookie});assert.equal(saved.response.status,200,JSON.stringify(saved.data));
  list=await request("/api/admin/common-options",{cookie});entry=list.data.options.find(option=>option.id===groupIds[0]);assert.equal(entry.links.length,2);assert.equal(entry.options[0].kitchenDescription,"새 조리");
  const disabled=await request("/api/admin/common-options",{method:"POST",cookie,body:{...edit,expectedHash:entry.expectedHash,active:false}});assert.equal(disabled.response.status,409);
  const targets=[{kind:"GROUP",id:entry.id,field:"name",key:`G:${entry.id}:name`},
    {kind:"OPTION",id:entry.options[0].id,field:"name",key:`O:${entry.options[0].id}:name`},
    {kind:"OPTION",id:entry.options[0].id,field:"description",key:`O:${entry.options[0].id}:description`}];
  for(const target of targets){
    const query=new URLSearchParams({section:"menu",kind:target.kind,id:String(target.id),field:target.field});
    const original=await request(`/api/admin/localization?${query}`,{cookie});assert.equal(original.response.status,200,JSON.stringify(original.data));
    for(const [index,locale] of ["en","ja","zh-CN","zh-TW"].entries()){
      const translated=await request("/api/admin/localization",{method:"POST",cookie,body:{action:"translation",target:{kind:target.kind,id:target.id,field:target.field},locale,text:`${tag} ${locale}`,sourceHash:original.data.translations[index].sourceHash,expectedText:null}});
      assert.equal(translated.response.status,200,JSON.stringify(translated.data));
    }
    const translations=await request(`/api/admin/localization?${query}`,{cookie});assert.ok(translations.data.translations.every(row=>row.state==="CURRENT"));
  }
  const qr=await request("/api/qr/menu-catalog"); assert.equal(qr.response.status,200);
  for(const menuId of menuIds) assert.ok(qr.data.modifierGroups.some(row=>row.menuId===menuId && row.modifierGroupId===entry.id));
  for(const target of targets)for(const locale of ["en","ja","zh-CN","zh-TW"]) assert.equal(qr.data.translations[target.key][locale],`${tag} ${locale}`);
  assert.doesNotMatch(JSON.stringify(qr.data),/kitchenDescription|새 조리/);
  if(process.argv.includes("--browser")) await withPromotionChrome({base,cookie},async({navigate,wait,evaluate,button,click})=>{
    await navigate("/tdkadm/menus/options");
    await wait(`document.body.innerText.includes(${JSON.stringify(tag)})`,"common option list");
    if(process.argv.includes("--diagnose")) { await new Promise(resolve=>setTimeout(resolve,5000)); console.log(JSON.stringify(await evaluate(`(() => { const button=[...document.querySelectorAll('button')].find(item=>item.textContent.includes(${JSON.stringify(tag)}) && item.textContent.includes('메뉴 2개')); const portal=document.querySelector('nextjs-portal'); return {ready:document.readyState,reactKeys:button?Object.getOwnPropertyNames(button).filter(key=>key.includes('react')):[],overlay:portal?.shadowRoot?.innerText?.slice(0,2000)??'',errors:window.__codexBrowserErrors,nextData:window.__next_f?.length,nextRuntime:typeof window.next,documentEnd:document.documentElement.outerHTML.slice(-1500),resources:performance.getEntriesByType('resource').filter(r=>r.initiatorType==='script').map(r=>({name:r.name,status:r.responseStatus,size:r.transferSize}))}; })()`))); return; }
    try { await wait(`(() => { if (document.body.innerText.includes('기본 설정') && document.body.innerText.includes('외국어 번역')) return true; const button = [...document.querySelectorAll('button')].find(item => item.textContent.includes(${JSON.stringify(tag)}) && item.textContent.includes('메뉴 2개')); if (button) button.click(); return false; })()`,"option editor tabs"); }
    catch (error) { console.log(JSON.stringify(await evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(item => item.textContent.includes(${JSON.stringify(tag)}) && item.textContent.includes('메뉴 2개')); const prop = button && Object.keys(button).find(key => key.startsWith('__reactProps$')); return { found: !!button, text: button?.textContent, reactHandler: prop ? typeof button[prop]?.onClick : null, tabCount: document.querySelectorAll('[role=tab]').length }; })()`))); throw error; }
    assert.equal(await evaluate(`[...document.querySelectorAll('input')].some(input => input.value === '새 조리')`),true);
    assert.equal(await evaluate(`document.body.innerText.includes(${JSON.stringify(`${tag}A`)}) && document.body.innerText.includes(${JSON.stringify(`${tag}B`)})`),true);
    const setInput=async(expression,value)=>evaluate(`(() => { const element=${expression}; if(!element) throw Error('field missing'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(element,${JSON.stringify(value)}); element.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    const field=label=>`[...document.querySelectorAll('label')].find(label=>label.textContent.trim().startsWith(${JSON.stringify(label)}))?.querySelector('input')`;
    await setInput(field("옵션명 검색"),tag); assert.equal(await evaluate(`!![...document.querySelectorAll('aside button')].find(b=>b.textContent.includes(${JSON.stringify(tag)}))`),true);
    await setInput(field("고객 표시 제목"),"면 조리 선택");
    await setInput(field("고객 표시 문구"),"단단하게");
    await setInput(field("QR 설명"),"고객 새 안내");
    await setInput(field("주방 조리용 설명"),"주방 새 지시");
    await evaluate(`document.querySelectorAll('input[name=default-option]')[1].click()`);
    await click(button("옵션 저장"));
    await wait(`document.body.innerText.includes('저장했습니다.')`,"option edit saved");
    await wait(`!![...document.querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(tag)}) && b.textContent.includes('면 조리 선택'))`,"edited option reloaded");
    await click(button("외국어 번역"));
    for (const language of ["영어","일본어","중국어 간체","중국어 번체"]) {
      const input=`document.querySelector('input[aria-label=${JSON.stringify(`${language} 번역`)}]')`;
      await wait(`!!(${input}) && !!(${input}).closest('section').querySelector('button')`,`${language} translation loaded`);
      await setInput(input,`${tag} ${language}`);
      await wait(`!(${input}).closest('section').querySelector('button').disabled`,`${language} save enabled`);
      await evaluate(`(${input}).closest('section').querySelector('button').click()`);
      await wait(`(${input}).closest('section').innerText.includes('저장했습니다.')`,`${language} saved`);
    }
    await click(button("기본 설정"));
    await click(button("옵션 복제"));
    await wait(`document.body.innerText.includes('새 옵션')`,"clone form");
    await click(button("옵션 저장"));
    await wait(`document.body.innerText.includes('저장했습니다.')`,"clone saved");
    await click(button("옵션 등록"));
    await setInput(field("옵션 관리명"),`${tag} browser`);
    await setInput(field("고객 표시 제목"),"사리 익힘");
    const choices=`[...document.querySelectorAll('label')].filter(label=>label.textContent.trim().startsWith('고객 표시 문구')).map(label=>label.querySelector('input'))`;
    await setInput(`(${choices})[0]`,"꼬들"); await setInput(`(${choices})[1]`,"부드럽게");
    await click(button("옵션 저장")); await wait(`document.body.innerText.includes('저장했습니다.')`,"browser creation saved");
    await evaluate(`document.querySelector('input[type=checkbox]').click()`); await click(button("옵션 저장"));
    await wait(`document.body.innerText.includes('저장했습니다.')`,"browser deactivation saved");
    await navigate("/tdkadm/menus");
    await wait(`document.body?.innerText.includes(${JSON.stringify(`${tag}A`)})`,"menu list");
    await wait(`(() => { if (document.body.innerText.includes('연결할 옵션') && document.body.innerText.includes('메뉴별 기본 선택값')) return true; const row = [...document.querySelectorAll('[role=button]')].find(item => item.textContent.includes(${JSON.stringify(`${tag}A`)})); if (row) row.click(); return false; })()`,"common option selector");
    const switchExpr=`document.querySelector('input[aria-label="옵션 사용"]')`;
    await evaluate(`(${switchExpr}).click()`); assert.equal(await evaluate(`(${switchExpr}).checked`),false);
    await evaluate(`(${switchExpr}).click()`); assert.equal(await evaluate(`(${switchExpr}).checked`),true);
    const selectOption=`[...document.querySelectorAll('label')].find(label=>label.textContent.includes('연결할 옵션'))?.querySelector('select')`;
    await evaluate(`(() => { const select=${selectOption}; const option=[...select.options].find(item=>item.textContent===${JSON.stringify(`${tag} 복사`)}); if(!option) throw Error('clone missing'); select.value=option.value; select.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    const defaultSelect=`[...document.querySelectorAll('label')].find(label=>label.textContent.includes('메뉴별 기본 선택값'))?.querySelector('select')`;
    await evaluate(`(() => { const select=${defaultSelect}; select.value='1'; select.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await click(button("저장",`document.querySelector('[role=dialog]')`));
    await wait(`!document.querySelector('[role=dialog]')`,"menu saved");
    const [[linked]]=await db.execute("SELECT mg.management_name,mo.pos_name FROM menu_modifier_groups l JOIN modifier_groups mg ON mg.modifier_group_id=l.modifier_group_id JOIN modifier_options mo ON mo.modifier_option_id=l.pos_choice_default_option_id WHERE l.menu_id=?",[menuIds[0]]);
    assert.equal(linked.management_name,`${tag} 복사`); assert.equal(linked.pos_name,"보통");
  });
  console.log(process.argv.includes("--diagnose") ? "TDK_POS_TEST ADM/QR HTTP: PASS; browser diagnostic only, interaction not verified" : "TDK_POS_TEST ADM/QR HTTP: create, clone, shared links, defaults, edit, disable guard and four translations PASS");
} finally {
  const [browserGroups]=await db.execute("SELECT modifier_group_id FROM modifier_groups WHERE management_name IN (?,?)",[`${tag} 복사`,`${tag} browser`]);
  for (const group of browserGroups) if (!groupIds.includes(Number(group.modifier_group_id))) groupIds.push(Number(group.modifier_group_id));
  if(menuIds.length)await db.execute(`DELETE FROM menu_modifier_groups WHERE menu_id IN (${menuIds.map(()=>"?").join(",")})`,menuIds);
  for(const groupId of groupIds)await db.execute("DELETE FROM modifier_groups WHERE modifier_group_id=? AND management_name IN (?,?,?,?)",[groupId,tag,`${tag} copy`,`${tag} 복사`,`${tag} browser`]);
  for(const menuId of menuIds)await db.execute("DELETE FROM menus WHERE menu_id=? AND category_id=?",[menuId,categoryId]);
  if(categoryId)await db.execute("DELETE FROM menu_categories WHERE category_id=? AND pos_name=?",[categoryId,tag]);
  if(sessionId)await db.execute("DELETE FROM staff_sessions WHERE staff_session_id=? AND staff_id=?",[sessionId,staffId]);
  if(trustId)await db.execute("DELETE FROM program_trust_tokens WHERE token_id=? AND enrolled_by_staff_id=?",[trustId,staffId]);
  if(staffId)await db.execute("DELETE FROM audit_logs WHERE staff_id=?",[staffId]);
  if(staffId)await db.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?",[staffId,tag]);
  const [[remaining]]=await db.execute("SELECT COUNT(*) AS n FROM staff WHERE staff_code=?",[tag]);assert.equal(Number(remaining.n),0);
  const [[residual]]=await db.execute(`SELECT (SELECT COUNT(*) FROM modifier_groups WHERE management_name IN (?,?,?,?)) AS groupsLeft,
    (SELECT COUNT(*) FROM menus WHERE menu_code IN (?,?)) AS menusLeft,
    (SELECT COUNT(*) FROM menu_categories WHERE pos_name=?) AS categoriesLeft,
    (SELECT COUNT(*) FROM audit_logs WHERE staff_id=?) AS auditsLeft`,[tag,`${tag} copy`,`${tag} 복사`,`${tag} browser`,`${tag}A`,`${tag}B`,tag,staffId??0]);
  assert.ok(Object.values(residual).every(value=>Number(value)===0),"synthetic fixture remains");
  await db.end();
}
