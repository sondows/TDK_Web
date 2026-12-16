import assert from "node:assert/strict";
import test from "node:test";
import { knowledgeDraft } from "./ai-knowledge-ui.ts";
import { parseKnowledgeInput } from "./ai-knowledge-model.ts";

test("new entries start OFF and food uses only the selected existing menu ID", () => {
  const menu = { menuId:10, name:"합성 메뉴", price:"1000", categoryName:"분류", isActive:0, isQrVisible:0 };
  const food = knowledgeDraft("FOOD", undefined, menu);
  assert.equal(food.enabled, false); assert.equal(food.menuId, 10); assert.equal(food.foodDetails.allergyStatus, "UNKNOWN");
  assert.equal("price" in food, false);
  for (const kind of ["STORE", "GUIDE", "FAQ"]) assert.equal(knowledgeDraft(kind).enabled, false);
});
test("editing copies existing values without mutating saved allergy details", () => {
  const details = { allergyStatus:"CONFIRMED", allergyNotes:"확인 내용" };
  const entry = { kind:"FOOD", category:"기타", menuId:10, title:"음식", content:"내용", foodDetails:details,
    enabled:1, sortOrder:2, revision:3, entryId:9, createdByStaffId:1, updatedByStaffId:1 };
  const draft = knowledgeDraft("FOOD", entry);
  assert.equal(draft.enabled, true); draft.foodDetails.allergyNotes = "변경"; assert.equal(details.allergyNotes, "확인 내용");
});
test("simple drafts use valid internal defaults and preserve existing FAQ and food metadata", () => {
  for (const kind of ["STORE", "GUIDE"]) {
    const draft = knowledgeDraft(kind); draft.content = "첫 줄\n둘째 줄";
    assert.ok(parseKnowledgeInput(draft)); assert.equal(draft.enabled, false);
  }
  const faq = { kind:"FAQ", category:"기존 분류", menuId:12, title:"기존 질문", content:"기존 답변", foodDetails:null,
    enabled:1, sortOrder:42, revision:4, entryId:3, createdByStaffId:1, updatedByStaffId:2 };
  const changedFaq = knowledgeDraft("FAQ", faq); changedFaq.content = "새 답변";
  assert.deepEqual([changedFaq.category, changedFaq.menuId, changedFaq.sortOrder, changedFaq.enabled], ["기존 분류", 12, 42, true]);
  assert.ok(parseKnowledgeInput(changedFaq));
  const menu = { menuId:10, name:"합성 메뉴", price:"1000", categoryName:null, isActive:1, isQrVisible:1 };
  const food = knowledgeDraft("FOOD", undefined, menu); food.content = "재료: 김치";
  assert.equal(parseKnowledgeInput(food).foodDetails.allergyStatus, "UNKNOWN");
  food.foodDetails.allergyStatus = "CONFIRMED"; food.foodDetails.allergyNotes = "기존 확인"; food.foodDetails.taste = "기존 맛";
  const saved = parseKnowledgeInput(food);
  assert.equal(saved.foodDetails.allergyNotes, "기존 확인"); assert.equal(saved.foodDetails.taste, "기존 맛");
});
