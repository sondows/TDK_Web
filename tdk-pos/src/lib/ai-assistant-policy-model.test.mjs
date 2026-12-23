import assert from "node:assert/strict";
import { test } from "node:test";
import { assistantRoleInstructions, DEFAULT_ASSISTANT_POLICY, validAssistantPolicy } from "./ai-assistant-policy-model.ts";

test("defaults reflect per-token limits and unlimited staff", () => {
  assert.equal(validAssistantPolicy(DEFAULT_ASSISTANT_POLICY), true);
  assert.deepEqual([DEFAULT_ASSISTANT_POLICY.tableLimit, DEFAULT_ASSISTANT_POLICY.externalLimit, DEFAULT_ASSISTANT_POLICY.staffDailyLimit], [20, 10, 50]);
  assert.deepEqual([DEFAULT_ASSISTANT_POLICY.tableUnlimited, DEFAULT_ASSISTANT_POLICY.externalUnlimited, DEFAULT_ASSISTANT_POLICY.staffUnlimited], [true, true, true]);
  assert.equal(validAssistantPolicy({ ...DEFAULT_ASSISTANT_POLICY, staffUnlimited: false, staffDailyLimit: null }), false);
  assert.equal(validAssistantPolicy({ ...DEFAULT_ASSISTANT_POLICY, staffUnlimited: false, staffDailyLimit: 0 }), true);
  assert.equal(validAssistantPolicy({ ...DEFAULT_ASSISTANT_POLICY, tableLimit: -1 }), false);
});
test("mandatory customer and staff roles remain separate for all supported languages", () => {
  const p = { ...DEFAULT_ASSISTANT_POLICY, customerRole: "추가 고객 지시", staffRole: "추가 직원 지시" };
  for (const language of ["ko", "en", "ja", "zh-CN", "zh-TW"]) {
    const customer = assistantRoleInstructions(p, "CUSTOMER", language, [{ title: "고객 역할", content: "신규 고객 지시" }]);
    const staff = assistantRoleInstructions(p, "STAFF", language, [{ title: "직원 역할", content: "신규 직원 지시" }]);
    assert.match(customer, /비공개 운영 정보/);
    assert.match(customer, /신규 고객 지시/);
    assert.doesNotMatch(customer, /추가 고객 지시|추가 직원 지시|신규 직원 지시/);
    assert.match(staff, /양방향 통역/);
    assert.match(staff, /신규 직원 지시/);
    assert.doesNotMatch(staff, /추가 고객 지시|추가 직원 지시|신규 고객 지시/);
    assert.ok(customer.includes(`응답 언어: ${language}`));
  }
  assert.throws(() => assistantRoleInstructions(p, "CUSTOMER", "unknown"), /INVALID_AI_POLICY/);
});
test("the legacy staff general-question flag does not enable general questions", () => {
  const policy = { ...DEFAULT_ASSISTANT_POLICY, staffGeneralQuestions: true };
  const staff = assistantRoleInstructions(policy, "STAFF", "ko");
  assert.match(staff, /일반 질문에는 답하지 않습니다/);
  assert.doesNotMatch(staff, /직원의 일반 질문도 허용/);
});
