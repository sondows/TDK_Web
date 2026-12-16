import assert from "node:assert/strict";
import test from "node:test";
import { isKnowledgeLocalizationField, knowledgeFieldSource, parseKnowledgeLocalizationPatch, selectKnowledgeSource, translationSourceHash, translationState } from "./ai-knowledge-localization-model.ts";

test("four knowledge kinds preserve independent fields and food controls", () => {
  for (const kind of ["STORE", "FOOD", "GUIDE", "FAQ"]) {
    const entry = { kind, title: "question", content: "answer", foodDetails: kind === "FOOD" ? JSON.stringify({ taste: "spicy", allergyStatus: "UNKNOWN" }) : null };
    assert.equal(knowledgeFieldSource(entry, "title"), "question");
    assert.equal(knowledgeFieldSource(entry, "content"), "answer");
    assert.equal(isKnowledgeLocalizationField(kind, "food_allergyStatus"), false);
    assert.equal(isKnowledgeLocalizationField(kind, "food_taste"), kind === "FOOD");
    if (kind === "FOOD") assert.equal(knowledgeFieldSource(entry, "food_taste"), "spicy");
  }
});
test("omission, clearing and per-field revision are distinct", () => {
  assert.equal(parseKnowledgeLocalizationPatch(undefined, "FAQ"), undefined);
  assert.deepEqual(parseKnowledgeLocalizationPatch({ title: { text: "  \n", revision: 2 }, content: { text: "line\nnext", revision: 7 } }, "FAQ"), { title: { text: null, revision: 2 }, content: { text: "line\nnext", revision: 7 } });
  assert.throws(() => parseKnowledgeLocalizationPatch({ food_taste: { text: "x", revision: 0 } }, "FAQ"));
  assert.throws(() => parseKnowledgeLocalizationPatch({ content: { text: "x", revision: -1 } }, "STORE"));
  assert.throws(() => parseKnowledgeLocalizationPatch({ content: { text: "x\0", revision: 0 } }, "STORE"));
});
test("FAQ question and answer hash changes remain independent", () => {
  const question = selectKnowledgeSource("foreign question", "question");
  const answer = selectKnowledgeSource(null, "answer");
  const hash = translationSourceHash(question.text);
  assert.equal(translationState(question.text, "translated question", hash), "CURRENT");
  assert.equal(translationState(selectKnowledgeSource("foreign question", "changed question").text, "translated question", hash), "CURRENT");
  assert.equal(translationState(selectKnowledgeSource(null, "changed question").text, "translated question", hash), "STALE");
  assert.equal(answer.text, "answer");
});
