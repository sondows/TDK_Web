import test from "node:test";
import assert from "node:assert/strict";
import { reasoningEffortsForModel, modelSupportsReasoningEffort } from "./ai-reasoning-effort.ts";

test("only documented reasoning levels are available for the two current TEST models", () => {
  assert.deepEqual(reasoningEffortsForModel("gpt-6-luna"),["none","low","medium","high","xhigh","max"]);
  assert.deepEqual(reasoningEffortsForModel("gpt-5.6-luna"),["none","low","medium","high","xhigh","max"]);
  assert.deepEqual(reasoningEffortsForModel("future-model"),[]);
  assert.equal(modelSupportsReasoningEffort("gpt-6-luna","none"),true);
  assert.equal(modelSupportsReasoningEffort("future-model","low"),false);
});
