import test from "node:test";
import assert from "node:assert/strict";
import { parseOpenAiTextResponse, requestModelsForOwnerProbe } from "./openai-provider.ts";

test("mocked model list uses fixed official endpoint and does not infer text capability", async () => {
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++; assert.equal(url, "https://api.openai.com/v1/models"); assert.equal(options.redirect, "error");
    return Response.json({ data: [{ id: "gpt-4.1" }, { id: "text-embedding-3-small" }] }, { headers: { "x-request-id": "req_test" } });
  };
  try {
    const result = await requestModelsForOwnerProbe("synthetic-key");
    assert.deepEqual(result.models, [{ id: "gpt-4.1", categoryHint: "UNKNOWN", textSupport: "UNKNOWN" }, { id: "text-embedding-3-small", categoryHint: "EMBEDDING", textSupport: "UNKNOWN" }]);
    assert.equal(result.requestId, "req_test"); assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

test("mocked provider errors are classified without leaking error text and are never retried", async () => {
  const original = globalThis.fetch;
  try {
    for (const [status, error, expected] of [[401, {}, "AUTH_FAILED"], [403, {}, "FORBIDDEN"], [404, { code: "model_not_found" }, "MODEL_UNAVAILABLE"],
      [429, { type: "rate_limit_error" }, "RATE_LIMIT"], [429, { code: "credit_balance_exhausted" }, "QUOTA_EXCEEDED"], [500, {}, "SERVER_ERROR"]]) {
      let calls = 0;
      globalThis.fetch = async () => { calls++; return Response.json({ error: { ...error, message: "sensitive test data" } }, { status }); };
      await assert.rejects(requestModelsForOwnerProbe("synthetic-key"), value => value.code === expected && !value.message.includes("sensitive"));
      assert.equal(calls, 1);
    }
    globalThis.fetch = async () => { throw new Error("private network details"); };
    await assert.rejects(requestModelsForOwnerProbe("synthetic-key"), { code: "NETWORK_ERROR" });
    globalThis.fetch = async () => Response.json({ data: "invalid" });
    await assert.rejects(requestModelsForOwnerProbe("synthetic-key"), { code: "INVALID_RESPONSE" });
    const controller = new AbortController(); controller.abort();
    await assert.rejects(requestModelsForOwnerProbe("synthetic-key", controller.signal), { code: "CANCELLED" });
  } finally { globalThis.fetch = original; }
});

test("mocked Responses output extracts text and independent token counters", () => {
  const result = parseOpenAiTextResponse({ id: "resp_test", model: "mock-text", status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "Hello" }] }],
    usage: { input_tokens: 10, output_tokens: 7, total_tokens: 17, input_tokens_details: { cached_tokens: 3 }, output_tokens_details: { reasoning_tokens: 2 } } });
  assert.equal(result.text, "Hello");
  assert.deepEqual(result.usage, { input: 10, cachedInput: 3, output: 7, reasoning: 2, total: 17 });
  assert.throws(() => parseOpenAiTextResponse({ id: "resp_test", model: "mock", status: "incomplete", output: [] }), { code: "INVALID_RESPONSE" });
});

test("connection timeout aborts once without retry", { timeout: 15000 }, async () => {
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async (_url, options) => {
    calls++;
    return new Promise((_resolve, reject) => options.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
  };
  try { await assert.rejects(requestModelsForOwnerProbe("synthetic-key"), { code: "TIMEOUT" }); assert.equal(calls, 1); }
  finally { globalThis.fetch = original; }
});
