import test from "node:test";
import assert from "node:assert/strict";
import { EMPTY_OPENAI_INFO, normalizeOpenAiInfo } from "./openai-management-model.ts";

test("reference fields allow empty values without billing information and accept only supported login methods", () => {
  assert.deepEqual(normalizeOpenAiInfo(EMPTY_OPENAI_INFO), EMPTY_OPENAI_INFO);
  assert.deepEqual(normalizeOpenAiInfo({ ...EMPTY_OPENAI_INFO, loginMethod: "Google", keyName: " Test " }), { ...EMPTY_OPENAI_INFO, loginMethod: "Google", keyName: "Test" });
  assert.equal(normalizeOpenAiInfo({ ...EMPTY_OPENAI_INFO, loginMethod: "unknown" }), null);
});

test("billing fields are rejected and retained reference fields reject card numbers and labeled secrets", () => {
  for (const field of ["cardIssuer", "cardAlias", "cardLast4", "billingMemo"]) {
    assert.equal(normalizeOpenAiInfo({ ...EMPTY_OPENAI_INFO, [field]: "" }), null);
  }
  for (const value of ["4111 1111 1111 1111", "CVC: 123", "비밀번호: test", `sk-test-${"x".repeat(20)}`]) {
    assert.equal(normalizeOpenAiInfo({ ...EMPTY_OPENAI_INFO, project: value }), null);
  }
  assert.equal(normalizeOpenAiInfo({ ...EMPTY_OPENAI_INFO, unknown: "x" }), null);
});
