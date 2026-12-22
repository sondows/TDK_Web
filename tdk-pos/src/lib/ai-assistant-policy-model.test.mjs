import assert from "node:assert/strict";
import { test } from "node:test";
import { assistantRoleInstructions, CUSTOMER_AI_ROLE, STAFF_AI_ROLE, DEFAULT_ASSISTANT_POLICY, validAssistantPolicy } from "./ai-assistant-policy-model.ts";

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
    const customer = assistantRoleInstructions(p, "CUSTOMER", language), staff = assistantRoleInstructions(p, "STAFF", language);
    assert.ok(customer.includes(CUSTOMER_AI_ROLE)); assert.ok(!customer.includes("추가 직원 지시"));
    assert.ok(staff.includes(STAFF_AI_ROLE)); assert.ok(!staff.includes("추가 고객 지시"));
    assert.ok(customer.includes(`응답 언어: ${language}`));
  }
  assert.throws(() => assistantRoleInstructions(p, "CUSTOMER", "unknown"), /INVALID_AI_POLICY/);
});
