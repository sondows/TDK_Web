import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { prepareCountedAdminMock } from "../src/lib/ai-admin-token-preflight.ts";

const code = ts.transpileModule(readFileSync(new URL("../src/lib/ai-admin-openai-http.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture(env = "test") {
  const exports = {}, calls = [];
  const executeAdminMock = async (input, provider, count) => {
    const prepared = await prepareCountedAdminMock(input.payload, count);
    calls.push(prepared);
    return provider({ modelId: prepared.providerRequest.model, payload: prepared.providerRequest, maxOutputTokens: prepared.outputTokenBound });
  };
  runInNewContext(code, { exports, require: name => name === "server-only" ? {} : name === "@/lib/ai-execution" ? { executeAdminMock } : {}, process: { env: { NODE_ENV: env } }, fetch: () => { throw Error("NETWORK_FORBIDDEN"); }, AbortSignal, Error });
  return { ...exports, calls };
}
const body = () => ({ id: "resp_test", model: "gpt-6-luna", status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "translation" }] }], usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 40, cache_write_tokens: 20, cache_write_tokens_details: { ttl_30m_tokens: 20, ttl_12h_tokens: 0 } }, output_tokens: 50, output_tokens_details: { reasoning_tokens: 10 }, total_tokens: 150 } });
const input = { purpose: "ADMIN_TRANSLATION", idempotencyKey: "synthetic_request_1234", payload: { model: "gpt-6-luna", instructions: "Translate faithfully", input: "김치찌개" } };
test("official-shaped mock HTTP calls use the same counted input and bound output", async () => {
  process.env.NODE_ENV = "test";
  const f = fixture(), requests = [];
  const result = await f.executeAdminHttpMock(input, async (path, request) => {
    requests.push({ path, request });
    return Response.json(path.endsWith("input_tokens") ? { object: "response.input_tokens", input_tokens: 100 } : body());
  });
  assert.equal(requests.length, 2); assert.equal(requests[0].path, "/v1/responses/input_tokens"); assert.equal(requests[1].path, "/v1/responses");
  for (const key of ["model", "input", "instructions"]) assert.equal(requests[0].request[key], requests[1].request[key]);
  assert.equal(requests[1].request.max_output_tokens, 2048); assert.equal(requests[1].request.prompt_cache_options.ttl, "30m");
  assert.equal(result.usage.cacheWrite30mTokens, 20); assert.equal(result.usage.cacheWrite12hTokens, 0); assert.equal(result.generatedResult, "translation");
});
test("HTTP errors and malformed count responses stop before generation", async () => {
  process.env.NODE_ENV = "test";
  for (const response of [new Response("failure", { status: 503 }), Response.json({ object: "response.input_tokens", input_tokens: 4097 })]) {
    let calls = 0;
    await assert.rejects(fixture().executeAdminHttpMock(input, async () => { calls++; return response; }));
    assert.equal(calls, 1);
  }
});
test("missing or inconsistent usage stays unverified; incomplete text is discarded", () => {
  const f = fixture(), r = body(); delete r.usage.input_tokens_details.cache_write_tokens_details;
  assert.equal(f.parseAdminOpenAiResponse(r).usage.cacheWrite30mTokens, undefined);
  const s = body(); s.usage.input_tokens_details.cache_write_tokens_details.ttl_30m_tokens = 19;
  assert.equal(f.parseAdminOpenAiResponse(s).usage.cacheWrite30mTokens, undefined);
  const t = body(); t.status = "incomplete"; assert.equal(f.parseAdminOpenAiResponse(t).generatedResult, null);
});
test("production transport and mock entry remain blocked", async () => {
  const f = fixture("production"); await assert.rejects(f.blockedAdminOpenAiPost("synthetic", "/v1/responses", {}), /ADMIN_PAID_TRANSPORT_NOT_READY/);
  await assert.rejects(f.executeAdminHttpMock(input, async () => { throw Error("NETWORK_FORBIDDEN"); }), /MOCK_EXECUTION_DISABLED/);
});
