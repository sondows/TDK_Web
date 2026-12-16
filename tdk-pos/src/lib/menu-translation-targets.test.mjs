import test from "node:test";
import assert from "node:assert/strict";
import {isCustomerTranslationGroup,isCustomerTranslationOption} from "./menu-translation-targets.ts";
test("internal QR addon groups, spacer, divider and linked placeholder are excluded",()=>{
  assert.equal(isCustomerTranslationGroup("__TDKON_QR_ADDON__:12"),false);
  for(const label of ["__TDKON_QR_ADDON_SPACER__","__TDKON_QR_ADDON_DIVIDER__","QR 메뉴 추가"]) assert.equal(isCustomerTranslationOption("__TDKON_QR_ADDON__:12",label),false);
  assert.equal(isCustomerTranslationOption("추가메뉴","기존 항목"),false);
});
test("actual customer options remain targets even if their text resembles a placeholder",()=>{
  assert.equal(isCustomerTranslationGroup("맵기 선택"),true);
  assert.equal(isCustomerTranslationOption("맵기 선택","보통"),true);
  assert.equal(isCustomerTranslationOption("맵기 선택","QR 메뉴 추가"),true);
  assert.equal(isCustomerTranslationOption("맵기 선택","__TDKON_QR_ADDON_DIVIDER__"),false);
});
