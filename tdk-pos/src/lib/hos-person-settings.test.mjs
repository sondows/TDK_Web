import assert from "node:assert/strict";
import test from "node:test";
import {
  HOS_PERSON_SETTING_KEYS, HOS_PERSON_SETTINGS_DEFAULTS, normalizeHosPersonSettings, resolveHosPersonSettings, qrAgeGuidance,
} from "./hos-person-settings.ts";

test("QR age guidance uses only saved values and formats parentheses", () => {
  assert.deepEqual(qrAgeGuidance([]), { adult: "", child: "" });
  assert.deepEqual(qrAgeGuidance([
    { settingKey: HOS_PERSON_SETTING_KEYS.adultAgeGuidance, settingValue: " ((중학생 이상)) " },
    { settingKey: HOS_PERSON_SETTING_KEYS.childAgeGuidance, settingValue: "  " },
    { settingKey: HOS_PERSON_SETTING_KEYS.adultLabel, settingValue: "비공개" },
  ]), { adult: "(중학생 이상)", child: "" });
  assert.deepEqual(qrAgeGuidance([{ settingKey: HOS_PERSON_SETTING_KEYS.childAgeGuidance, settingValue: "초등학생 이하" }]),
    { adult: "", child: "(초등학생 이하)" });
});

test("uses the four requested defaults when settings are absent", () => {
  assert.deepEqual(resolveHosPersonSettings([]), HOS_PERSON_SETTINGS_DEFAULTS);
});

test("resolves each saved label independently and falls back for malformed rows", () => {
  assert.deepEqual(resolveHosPersonSettings([
    { settingKey: HOS_PERSON_SETTING_KEYS.adultLabel, settingValue: " 일반 " },
    { settingKey: HOS_PERSON_SETTING_KEYS.adultAgeGuidance, settingValue: "중학생 이상" },
    { settingKey: HOS_PERSON_SETTING_KEYS.childLabel, settingValue: "" },
    { settingKey: HOS_PERSON_SETTING_KEYS.childAgeGuidance, settingValue: "초등학생 이하" },
  ]), {
    adultLabel: "일반", adultAgeGuidance: "중학생 이상",
    childLabel: HOS_PERSON_SETTINGS_DEFAULTS.childLabel, childAgeGuidance: "초등학생 이하",
  });
});

test("trims, accepts independent plain text values, and rejects blanks, controls, and overlong fields", () => {
  assert.deepEqual(normalizeHosPersonSettings({
    adultLabel: " 일반 ", adultAgeGuidance: "중학생 이상", childLabel: "어린이", childAgeGuidance: "초등학생 이하",
  }), { adultLabel: "일반", adultAgeGuidance: "중학생 이상", childLabel: "어린이", childAgeGuidance: "초등학생 이하" });
  for (const invalid of [
    null,
    { ...HOS_PERSON_SETTINGS_DEFAULTS, adultLabel: "   " },
    { ...HOS_PERSON_SETTINGS_DEFAULTS, childAgeGuidance: "12세\n이하" },
    { ...HOS_PERSON_SETTINGS_DEFAULTS, childLabel: "아".repeat(41) },
    { ...HOS_PERSON_SETTINGS_DEFAULTS, adultAgeGuidance: 13 },
  ]) assert.equal(normalizeHosPersonSettings(invalid), null);
});
