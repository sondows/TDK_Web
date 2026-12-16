import test from "node:test";
import assert from "node:assert/strict";
import {unlinkedLocalizationItems} from "./information-localization-list.ts";
test("unlinked categories and options remain reachable without treating missing link data as empty",()=>{
  const rows=[{kind:"CATEGORY",id:1,menuIds:[]},{kind:"GROUP",id:2,menuIds:[1]},{kind:"OPTION",id:3,menuIds:[]},{kind:"GROUP",id:4},{kind:"MENU",id:5,menuIds:[]}];
  assert.deepEqual(unlinkedLocalizationItems(rows).map(row=>row.id),[1,3]);
});
