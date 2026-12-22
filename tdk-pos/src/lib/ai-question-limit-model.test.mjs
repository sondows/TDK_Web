import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeQuestionLimits, validQuestionLimit } from "./ai-question-limit-model.ts";

test("unset and zero remain distinct", () => {
  assert.deepEqual(decodeQuestionLimits(undefined), { revision: 0, daily: null, session: null });
  assert.deepEqual(decodeQuestionLimits('{"daily":0,"session":20,"revision":3}'), { revision: 3, daily: 0, session: 20 });
});
test("invalid values and malformed saved settings are rejected", () => {
  for (const value of [-1, 1.2, "1", 2147483648, undefined, NaN]) assert.equal(validQuestionLimit(value), false);
  for (const text of ['{}', '{"revision":0,"daily":-1,"session":null}', 'null', 'bad']) assert.throws(() => decodeQuestionLimits(text), /QUESTION_LIMIT_CORRUPT/);
});
