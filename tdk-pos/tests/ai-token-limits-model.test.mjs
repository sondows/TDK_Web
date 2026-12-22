import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAiTokenLimits } from "../src/lib/ai-token-limits-model.ts";
test("token defaults apply only when values are absent", () => {
  assert.deepEqual(resolveAiTokenLimits({}), { maxInputTokens: 10000, maxOutputTokens: 1000 });
  assert.deepEqual(resolveAiTokenLimits({ maxInputTokens: 4096, maxOutputTokens: 500 }), { maxInputTokens: 4096, maxOutputTokens: 500 });
  for (const value of [null, 0, -1, 1.5, "500"]) assert.throws(() => resolveAiTokenLimits({ maxOutputTokens: value }), /INVALID_TOKEN_LIMIT/);
});
