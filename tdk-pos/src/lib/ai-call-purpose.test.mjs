import assert from "node:assert/strict";
import test from "node:test";
import { classifyAiCallPurpose } from "./ai-call-purpose.ts";
import { ADMIN_AI_SETTING_KEYS, decodeAdminAiSettings } from "./admin-ai-settings-model.ts";

test("registered purposes select exactly one independent budget area", () => {
  for (const purpose of ["ORDER", "TRANSLATION"]) assert.deepEqual(classifyAiCallPurpose(purpose), { purpose, area: "CUSTOMER", budgetDomains: ["GLOBAL", "CUSTOMER"] });
  for (const purpose of ["ADMIN_DESCRIPTION_GENERATION", "ADMIN_TRANSLATION"]) assert.deepEqual(classifyAiCallPurpose(purpose), { purpose, area: "ADMIN", budgetDomains: ["GLOBAL", "ADMIN"] });
  for (const purpose of ["", "ADMIN", "order", "__proto__", null, undefined, {}, 1]) assert.equal(classifyAiCallPurpose(purpose), null);
});
test("missing administrator configuration is OFF with no customer-model fallback", () => {
  assert.deepEqual(decodeAdminAiSettings([{ settingKey: "ai_assistant_v1_orderEnabled", settingValue: "true" }, { settingKey: "ai_assistant_v1_translationModel", settingValue: '"customer"' }]), { enabled: false, descriptionModel: null, translationModel: null, descriptionEnabled: false, translationEnabled: false });
  const same = '"synthetic-model"';
  assert.deepEqual(decodeAdminAiSettings(ADMIN_AI_SETTING_KEYS.slice(0,3).map((settingKey, index) => ({ settingKey, settingValue: index ? same : "true" }))), { enabled: true, descriptionModel: "synthetic-model", translationModel: "synthetic-model", descriptionEnabled: true, translationEnabled: true });
  assert.equal(decodeAdminAiSettings([{ settingKey: ADMIN_AI_SETTING_KEYS[0], settingValue: "true" }, { settingKey: ADMIN_AI_SETTING_KEYS[3], settingValue: "false" }]).descriptionEnabled, false);
  for (const value of ['"true"', "null", "{", "1"]) assert.throws(() => decodeAdminAiSettings([{ settingKey: ADMIN_AI_SETTING_KEYS[0], settingValue: value }]));
  assert.throws(() => decodeAdminAiSettings([{ settingKey: ADMIN_AI_SETTING_KEYS[1], settingValue: '"bad model"' }]));
});
