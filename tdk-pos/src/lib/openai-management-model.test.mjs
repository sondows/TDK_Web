import test from "node:test";
import assert from "node:assert/strict";
import { EMPTY_OPENAI_INFO, normalizeOpenAiInfo } from "./openai-management-model.ts";

test("reference fields are optional and accept only supported login methods and four card digits", () => {
  assert.deepEqual(normalizeOpenAiInfo(EMPTY_OPENAI_INFO), EMPTY_OPENAI_INFO);
  assert.equal(normalizeOpenAiInfo({ ...EMPTY_OPENAI_INFO, loginMethod: "Google", cardLast4: "0123" }).cardLast4, "0123");
  for (const cardLast4 of ["12", "12345", "12ab"]) assert.equal(normalizeOpenAiInfo({ ...EMPTY_OPENAI_INFO, cardLast4 }), null);
  assert.equal(normalizeOpenAiInfo({ ...EMPTY_OPENAI_INFO, loginMethod: "unknown" }), null);
});

test("reference fields reject card numbers and labeled secrets", () => {
  for (const billingMemo of ["4111 1111 1111 1111", "CVC: 123", "비밀번호: test", `sk-test-${"x".repeat(20)}`]) {
    assert.equal(normalizeOpenAiInfo({ ...EMPTY_OPENAI_INFO, billingMemo }), null);
  }
  assert.equal(normalizeOpenAiInfo({ ...EMPTY_OPENAI_INFO, unknown: "x" }), null);
});
