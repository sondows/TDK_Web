import assert from "node:assert/strict";
import test from "node:test";
import { parseKnowledgeInput } from "./ai-knowledge-model.ts";

const faq = { kind: "FAQ", category: "식사", menuId: null, title: "질문", content: "직접 확인한 답변", foodDetails: null, enabled: false, sortOrder: 0 };
test("FAQ is explicit content and does not accept extra privileged fields", () => {
  assert.deepEqual(parseKnowledgeInput(faq), faq);
  assert.equal(parseKnowledgeInput({ ...faq, content: " " }), null);
  assert.equal(parseKnowledgeInput({ ...faq, price: "10" }), null);
  assert.equal(parseKnowledgeInput({ ...faq, enabled: 1 }), null);
});
test("food guidance is linked by menu ID and unknown allergy cannot be declared safe", () => {
  const food = { ...faq, kind: "FOOD", menuId: 7, content: "", foodDetails: { allergyStatus: "UNKNOWN" } };
  assert.equal(parseKnowledgeInput(food)?.foodDetails?.allergyNotes, "");
  assert.equal(parseKnowledgeInput({ ...food, menuId: null }), null);
  assert.equal(parseKnowledgeInput({ ...food, foodDetails: { allergyStatus: "UNKNOWN", allergyNotes: "없음" } }), null);
  assert.equal(parseKnowledgeInput({ ...food, foodDetails: { allergyStatus: "CONFIRMED", allergyNotes: "" } }), null);
  assert.ok(parseKnowledgeInput({ ...food, foodDetails: { allergyStatus: "CONFIRMED", allergyNotes: "밀 함유 확인" } }));
});
test("store categories exclude separate hours, price, address and phone records", () => {
  const store = { ...faq, kind: "STORE", category: "PARKING" };
  assert.ok(parseKnowledgeInput(store));
  for (const category of ["HOURS", "PRICE", "ADDRESS", "PHONE"]) assert.equal(parseKnowledgeInput({ ...store, category }), null);
  assert.equal(parseKnowledgeInput({ ...store, menuId: 1 }), null);
  assert.equal(parseKnowledgeInput({ ...faq, title: "x".repeat(201) }), null);
});
