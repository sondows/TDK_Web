import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const c=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",connectTimeout:5000});
const token=`QRTR_${randomBytes(8).toString("hex")}`;let staffId,categoryId,menuId,linkedId,normalGroup,addonGroup,pool;
const tables=["staff","menus","menu_categories","menu_localization_sources","menu_localization_entries","qr_menu_descriptions","modifier_groups","modifier_options","menu_modifier_groups","audit_logs"];
async function snapshot(){const result={};for(const table of tables){const [rows]=await c.query(`SELECT * FROM \`${table}\``);result[table]={count:rows.length,hash:createHash("sha256").update(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort())).digest("hex")};}return result;}
const before=await snapshot();
try{
  const [[identity]]=await c.query("SELECT DATABASE() name");assert.equal(identity.name,"TDK_POS_TEST");
  let result;[result]=await c.execute("INSERT INTO staff (staff_code,name,role,is_active) VALUES (?,?,'STAFF',0)",[token,token]);staffId=Number(result.insertId);globalThis.__qrTestStaff={staffId};
  [result]=await c.execute("INSERT INTO menu_categories (pos_name,is_active) VALUES (?,0)",[token]);categoryId=Number(result.insertId);
  [result]=await c.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,1000,0,0)",[token,token,categoryId]);menuId=Number(result.insertId);
  [result]=await c.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,1000,0,0)",[`${token}_addon`,`${token} addon`,categoryId]);linkedId=Number(result.insertId);
  await c.execute("INSERT INTO qr_menu_descriptions (menu_id,locale_code,short_description,detail_description,origin_description) VALUES (?,'ko',?,?,?)",[menuId,"국내 간단","국내 상세","원산지"]);
  [result]=await c.execute("INSERT INTO modifier_groups (pos_name,is_active) VALUES (?,0)",[`${token} group`]);normalGroup=Number(result.insertId);
  [result]=await c.execute("INSERT INTO modifier_groups (pos_name,is_active) VALUES (?,0)",[`__TDKON_QR_ADDON__:${menuId}`]);addonGroup=Number(result.insertId);
  await c.execute("INSERT INTO menu_modifier_groups (menu_id,modifier_group_id) VALUES (?,?),(?,?)",[menuId,normalGroup,menuId,addonGroup]);
  [result]=await c.execute("INSERT INTO modifier_options (modifier_group_id,pos_name,is_active) VALUES (?, ?,0)",[normalGroup,`${token} option`]);const normalOption=Number(result.insertId);
  const internal=[];for(const name of ["__TDKON_QR_ADDON_SPACER__","__TDKON_QR_ADDON_DIVIDER__","QR 메뉴 추가"]){[result]=await c.execute("INSERT INTO modifier_options (modifier_group_id,pos_name,linked_menu_id,is_active) VALUES (?,?,?,0)",[addonGroup,name,name==="QR 메뉴 추가"?linkedId:null]);internal.push(Number(result.insertId));}
  globalThis.__qrTestCatalog={categories:[{categoryId,name:token}],menus:[{menuId,name:token},{menuId:linkedId,name:`${token} addon`}],modifierGroups:[{modifierGroupId:normalGroup,modifierOptionId:normalOption}]};
  ({pool}=await import("../src/db/index.ts"));const admin=await import("../src/app/api/admin/localization/route.ts"),qr=await import("../src/app/api/qr/menu-catalog/route.ts"),display=await import("../src/lib/qr-menu-translations.ts");
  const post=body=>admin.POST(new Request("https://test.local/api/admin/localization",{method:"POST",headers:{origin:"https://test.local","content-type":"application/json"},body:JSON.stringify(body)}));
  const get=async field=>{const query=new URLSearchParams({section:"menu",kind:"MENU",id:String(menuId),field});const response=await admin.GET(new Request(`https://test.local/api/admin/localization?${query}`));assert.equal(response.status,200);return response.json();};
  for(const [field,text,revision] of [["short","외국인 간단",0],["detail","외국인 상세",1]]){const response=await post({action:"source",target:{kind:"MENU",id:menuId,field},text,revision});assert.equal(response.status,200);}
  for(const field of ["short","detail"]){const data=await get(field);for(const [i,locale] of ["en","ja","zh-CN","zh-TW"].entries()){const response=await post({action:"translation",target:{kind:"MENU",id:menuId,field},locale,text:`${field}-${locale}`,sourceHash:data.translations[i].sourceHash,expectedText:null});assert.equal(response.status,200);}}
  for(const target of [{kind:"MENU",id:linkedId,field:"name"},{kind:"OPTION",id:normalOption,field:"name"}]){const query=new URLSearchParams({section:"menu",kind:target.kind,id:String(target.id),field:target.field});const response=await admin.GET(new Request(`https://test.local/api/admin/localization?${query}`));assert.equal(response.status,200);const value=await response.json();assert.equal((await post({action:"translation",target,locale:"en",text:`translated-${target.kind}`,sourceHash:value.translations[0].sourceHash,expectedText:null})).status,200);}
  const originModel=await import("../src/lib/qr-menu-description-model.ts");const rich=originModel.encodeQrOriginDocument({text:"Pork: Korea\nCabbage: Korea",boldRanges:[[0,4]]});const origin=await get("origin");assert.equal((await post({action:"translation",target:{kind:"MENU",id:menuId,field:"origin"},locale:"en",text:rich,sourceHash:origin.translations[0].sourceHash,expectedText:null})).status,200);
  const listed=await (await admin.GET(new Request("https://test.local/api/admin/localization?section=menu"))).json();
  assert.ok(listed.items.some(x=>x.kind==="OPTION"&&x.id===normalOption));assert.ok(listed.items.some(x=>x.kind==="MENU"&&x.id===linkedId));assert.ok(!listed.items.some(x=>x.kind==="GROUP"&&x.id===addonGroup));assert.ok(!listed.items.some(x=>x.kind==="OPTION"&&internal.includes(x.id)));
  let response=await qr.GET();assert.equal(response.status,200);assert.equal(response.headers.get("cache-control"),"no-store");let data=await response.json();
  for(const locale of ["en","ja","zh-CN","zh-TW"])for(const field of ["short","detail"])assert.equal(display.qrTranslatedText(data.translations,locale,`M:${menuId}:${field}`,"한국어"),`${field}-${locale}`);
  assert.equal(display.qrTranslatedText(data.translations,"en",`M:${linkedId}:name`,`${token} addon`),"translated-MENU");assert.equal(display.qrTranslatedText(data.translations,"en",`O:${normalOption}:name`,`${token} option`),"translated-OPTION");
  assert.deepEqual(originModel.qrOriginTextRuns(data.translations[`M:${menuId}:origin`].en),[{text:"Pork",bold:true},{text:": Korea\nCabbage: Korea",bold:false}]);
  assert.equal(display.qrTranslatedText(data.translations,"ko",`M:${menuId}:short`,"국내 간단"),"국내 간단");
  assert.equal((await post({action:"source",target:{kind:"MENU",id:menuId,field:"short"},text:"변경된 원문",revision:2})).status,200);
  assert.equal((await get("short")).translations[0].state,"STALE");data=await (await qr.GET()).json();assert.equal(data.translations[`M:${menuId}:short`],undefined);assert.equal(data.translations[`M:${menuId}:detail`].en,"detail-en");
  console.log(JSON.stringify({database:identity.name,admin:"MOCK_AUTH_REAL_SERVICE",qrApi:"REAL_HANDLER_MOCK_CATALOG",languages:4,hashAndFallback:"PASS",internalTargets:"EXCLUDED"}));
}finally{
  if(addonGroup)await c.execute("DELETE FROM modifier_groups WHERE modifier_group_id=? AND pos_name=?",[addonGroup,`__TDKON_QR_ADDON__:${menuId}`]);
  if(normalGroup)await c.execute("DELETE FROM modifier_groups WHERE modifier_group_id=? AND pos_name=?",[normalGroup,`${token} group`]);
  if(menuId)await c.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?",[menuId,token]);
  if(linkedId)await c.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?",[linkedId,`${token}_addon`]);
  if(categoryId)await c.execute("DELETE FROM menu_categories WHERE category_id=? AND pos_name=?",[categoryId,token]);
  if(staffId)await c.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?",[staffId,token]);
  if(pool)await pool.end();assert.deepEqual(await snapshot(),before,"protected data changed; do not restore automatically");console.log(JSON.stringify({protectedHash:"MATCH",syntheticRemaining:0}));await c.end();
}
