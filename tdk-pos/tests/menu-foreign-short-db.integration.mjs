import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});
assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const c=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST",connectTimeout:5000});
const token=`SHORT_${randomBytes(8).toString("hex")}`;
let staffId,categoryId,menuId,pool;
const tables=["menus","menu_categories","qr_menu_descriptions","menu_localization_sources","menu_localization_entries","staff","audit_logs"];
async function snapshot(){const result={};for(const table of tables){const [rows]=await c.query(`SELECT * FROM \`${table}\``);result[table]={count:rows.length,hash:createHash("sha256").update(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort())).digest("hex")};}return result;}
const before=await snapshot();
try {
  const [[db]]=await c.query("SELECT DATABASE() AS name");assert.equal(db.name,"TDK_POS_TEST");
  const [staff]=await c.execute("INSERT INTO staff (staff_code,name,role,is_active) VALUES (?,?,'STAFF',0)",[token,token]);staffId=Number(staff.insertId);
  const [category]=await c.execute("INSERT INTO menu_categories (pos_name,is_active) VALUES (?,0)",[token]);categoryId=Number(category.insertId);
  const [menu]=await c.execute("INSERT INTO menus (menu_code,pos_name,category_id,price,is_active,is_qr_visible) VALUES (?,?,?,1000,0,0)",[token,token,categoryId]);menuId=Number(menu.insertId);
  await c.execute("INSERT INTO qr_menu_descriptions (menu_id,locale_code,short_description,detail_description) VALUES (?,'ko',?,?)",[menuId,"국내용 간단","국내용 상세"]);
  const service=await import("../src/lib/menu-localization.ts");({pool}=await import("../src/db/index.ts"));
  const short={kind:"MENU",id:menuId,field:"short"},detail={kind:"MENU",id:menuId,field:"detail"};
  assert.equal((await service.readLocalizedField(short,"en")).sourceText,"국내용 간단");
  await service.saveMenuLocalizationSource(menuId,"외국인용 상세",0,staffId);
  await service.saveMenuForeignShortSource(menuId,"외국인용 간단",1,staffId);
  for(const locale of ["en","ja","zh-CN","zh-TW"]){for(const target of [short,detail]){const initial=await service.readLocalizedField(target,locale);await service.saveLocalizedField({target,locale,text:`${locale}-${target.field}`,expectedSourceHash:initial.sourceHash,staffId,manuallyEdited:true});}}
  const {loadQrMenuTranslations}=await import("../src/lib/qr-menu-translations-server.ts");
  const catalog={categories:[],menus:[{menuId,name:token}],modifierGroups:[]};
  assert.equal((await loadQrMenuTranslations(catalog))[`M:${menuId}:short`].en,"en-short");
  await service.saveMenuForeignShortSource(menuId,"변경된 간단",2,staffId);
  for(const locale of ["en","ja","zh-CN","zh-TW"]){assert.equal((await service.readLocalizedField(short,locale)).state,"STALE");assert.equal((await service.readLocalizedField(detail,locale)).state,"CURRENT");}
  const qr=await loadQrMenuTranslations(catalog);assert.equal(qr[`M:${menuId}:short`],undefined);assert.equal(qr[`M:${menuId}:detail`].en,"en-detail");
  await assert.rejects(service.saveMenuForeignShortSource(menuId,"stale",2,staffId),/REVISION_CONFLICT/);
  await service.saveMenuForeignShortSource(menuId,"",3,staffId);
  assert.equal((await service.readLocalizedField(short,"en")).sourceText,"국내용 간단");
  assert.equal((await service.readLocalizedField(detail,"en")).sourceText,"외국인용 상세");
  const [[description]]=await c.execute("SELECT short_description,detail_description FROM qr_menu_descriptions WHERE menu_id=? AND locale_code='ko'",[menuId]);
  assert.deepEqual(description,{short_description:"국내용 간단",detail_description:"국내용 상세"});
  console.log(JSON.stringify({database:db.name,sourceSave:"PASS",fourLanguages:"PASS",independentStale:"PASS",fallback:"PASS",revisionConflict:"PASS",korean:"PRESERVED"}));
} finally {
  if(menuId) await c.execute("DELETE FROM menus WHERE menu_id=? AND menu_code=?",[menuId,token]);
  if(categoryId) await c.execute("DELETE FROM menu_categories WHERE category_id=? AND pos_name=?",[categoryId,token]);
  if(staffId) await c.execute("DELETE FROM staff WHERE staff_id=? AND staff_code=?",[staffId,token]);
  if(pool) await pool.end();
  const after=await snapshot();assert.deepEqual(after,before,"Protected data changed; do not restore automatically");
  console.log(JSON.stringify({protectedHash:"MATCH",syntheticRemaining:0}));
  await c.end();
}
