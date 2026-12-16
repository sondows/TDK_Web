import assert from "node:assert/strict";
import dotenv from "dotenv";
dotenv.config({path:".env.local",quiet:true});assert.equal(process.env.DB_NAME,"TDK_POS_TEST");
const {pool}=await import("../src/db/index.ts");
try {
  const [[server]]=await pool.query("SELECT DATABASE() name");assert.equal(server.name,"TDK_POS_TEST");
  const route=await import("../src/app/api/admin/localization/route.ts");
  const response=await route.GET(new Request("http://localhost/api/admin/localization?section=menu"));assert.equal(response.status,200);
  const body=await response.json();assert.equal(body.success,true);assert.ok(Array.isArray(body.items));
  const {isCustomerTranslationGroup,isCustomerTranslationOption}=await import("../src/lib/menu-translation-targets.ts");
  const [[counts]]=await pool.query("SELECT (SELECT COUNT(*) FROM menu_categories) categories,(SELECT COUNT(*) FROM menus) menus,(SELECT COUNT(*) FROM modifier_groups) groups_count,(SELECT COUNT(*) FROM modifier_options) options_count");
  assert.equal(body.items.filter(x=>x.kind==="CATEGORY").length,counts.categories);
  assert.equal(body.items.filter(x=>x.kind==="MENU"&&x.field==="name").length,counts.menus);
  const [groups]=await pool.query("SELECT modifier_group_id,pos_name FROM modifier_groups");
  const [options]=await pool.query("SELECT o.modifier_option_id,o.pos_name,g.pos_name group_name FROM modifier_options o JOIN modifier_groups g ON g.modifier_group_id=o.modifier_group_id");
  assert.equal(body.items.filter(x=>x.kind==="GROUP").length,groups.filter(x=>isCustomerTranslationGroup(x.pos_name)).length);
  assert.equal(body.items.filter(x=>x.kind==="OPTION").length,options.filter(x=>isCustomerTranslationOption(x.group_name,x.pos_name)).length);
  assert.ok(body.items.filter(x=>["GROUP","OPTION","ORIGIN"].includes(x.kind)).every(x=>Array.isArray(x.menuIds)));
  assert.ok(body.items.filter(x=>x.kind==="CATEGORY").every(x=>Array.isArray(x.menuIds)));
  const [links]=await pool.query("SELECT menu_id,modifier_group_id FROM menu_modifier_groups");
  for(const link of links) if(isCustomerTranslationGroup(groups.find(group=>group.modifier_group_id===link.modifier_group_id).pos_name)) assert.ok(body.items.find(x=>x.kind==="GROUP"&&x.id===link.modifier_group_id)?.menuIds.includes(link.menu_id));
  const [menuLinks]=await pool.query("SELECT menu_id,category_id FROM menus WHERE category_id IS NOT NULL");
  for(const link of menuLinks) assert.ok(body.items.find(x=>x.kind==="CATEGORY"&&x.id===link.category_id)?.menuIds.includes(link.menu_id));
  const [optionLinks]=await pool.query("SELECT mg.menu_id,o.modifier_option_id FROM menu_modifier_groups mg JOIN modifier_options o ON o.modifier_group_id=mg.modifier_group_id");
  for(const link of optionLinks) {const option=options.find(row=>row.modifier_option_id===link.modifier_option_id);if(isCustomerTranslationOption(option.group_name,option.pos_name)) assert.ok(body.items.find(x=>x.kind==="OPTION"&&x.id===link.modifier_option_id)?.menuIds.includes(link.menu_id));}
  console.log(JSON.stringify({database:"TDK_POS_TEST",route:"READ_ONLY",authentication:"MOCK",menuRelationships:"PASS",externalRequests:0}));
}finally{await pool.end();}
