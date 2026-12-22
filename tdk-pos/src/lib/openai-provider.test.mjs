import test from "node:test";
import assert from "node:assert/strict";
import { parseOpenAiTextResponse, requestModelsForOwnerProbe, requestOpenAiModelTest, requestAssistantResponses } from "./openai-provider.ts";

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

test("retired direct owner model probe cannot send a paid request", async () => {
  const original=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;throw Error("must not call");};
  try {
    await assert.rejects(requestOpenAiModelTest(),{code:"SERVICE_DISABLED"});
    assert.equal(calls,0);
  } finally {globalThis.fetch=original;}
});

test("common Responses adapter sends one bounded request and records actual usage", async () => {
  const original=globalThis.fetch; let calls=0;
  globalThis.fetch=async (url,options)=>{
    calls++; assert.equal(url,"https://api.openai.com/v1/responses"); assert.equal(options.redirect,"error");
    const body=JSON.parse(options.body); assert.equal(body.model,"gpt-6-luna"); assert.deepEqual(body.reasoning,{effort:"low"});
    assert.equal(body.max_output_tokens,16); assert.equal(body.store,false);
    return Response.json({id:"resp_test",model:"gpt-6-luna",status:"completed",output:[{type:"message",content:[{type:"output_text",text:"OK"}]}],
      usage:{input_tokens:3,output_tokens:1,total_tokens:4,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:0}}});
  };
  try {
    const result=await requestAssistantResponses("synthetic-key",{model:"gpt-6-luna",instructions:"Reply with OK",input:"OK",max_output_tokens:16,reasoning:{effort:"low"},store:false,service_tier:"default"},1000);
    assert.equal(result.success,true);assert.equal(result.responseModel,"gpt-6-luna");assert.equal(result.answer,"OK");
    assert.deepEqual(result.usage,{inputTokens:3,cachedInputTokens:0,outputTokens:1,reasoningTokens:0});
    assert.ok(Number.isInteger(result.durationMs));assert.equal(calls,1);
  }
  finally { globalThis.fetch=original; }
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

test("assistant sends the final payload once and preserves incomplete usage", async () => {
  const original = globalThis.fetch;
  const payload = {model:"gpt-6-luna", input:"question", instructions:"role", reasoning:{effort:"low"}, max_output_tokens:1000,store:false,service_tier:"default"};
  const usage = {input_tokens:12,input_tokens_details:{cached_tokens:2},output_tokens:1000,output_tokens_details:{reasoning_tokens:998}};
  let calls = 0;
  try {
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.equal(url, "https://api.openai.com/v1/responses");
      assert.deepEqual(JSON.parse(options.body), payload);
      return Response.json({id:"resp_test",model:"gpt-6-luna",status:"incomplete",incomplete_details:{reason:"max_output_tokens"},output:[],usage});
    };
    const result = await requestAssistantResponses("synthetic-key",payload,1000);
    assert.equal(result.success,false);
    assert.equal(result.error,"OUTPUT_LIMIT_REACHED");
    assert.deepEqual(result.usage,{inputTokens:12,cachedInputTokens:2,outputTokens:1000,reasoningTokens:998});
    assert.equal(calls,1);
    globalThis.fetch = async () => { calls++; return Response.json({id:"resp_test",model:"gpt-6-luna",status:"completed",output:[{type:"message",content:[{type:"output_text",text:"answer"}]}]}); };
    const unknown = await requestAssistantResponses("synthetic-key",payload,1000);
    assert.equal(unknown.success,true); assert.equal(unknown.answer,"answer"); assert.equal(unknown.usage,null);
    globalThis.fetch = async () => { calls++; throw Error("network"); };
    const error = await requestAssistantResponses("synthetic-key",payload,1000);
    assert.equal(error.uncertain,true); assert.equal(error.usage,null); assert.equal(calls,3);
  } finally { globalThis.fetch = original; }
});

test("common adapter maps provider errors and timeout without a second transmission",async()=>{
  const original=globalThis.fetch;
  const payload={model:"gpt-6-luna",input:"test",instructions:"test",reasoning:{effort:"low"},max_output_tokens:100,store:false,service_tier:"default"};
  try {
    for(const [status,body,expected,uncertain] of [
      [401,{},"AUTH_FAILED",false],[403,{},"FORBIDDEN",false],[404,{},"MODEL_UNAVAILABLE",false],
      [429,{code:"insufficient_quota"},"QUOTA_EXCEEDED",false],[429,{code:"rate_limit_exceeded"},"RATE_LIMIT",false],
      [500,{},"SERVER_ERROR",true],
    ]){
      let calls=0;
      globalThis.fetch=async()=>{calls++;return Response.json({error:body},{status});};
      const result=await requestAssistantResponses("synthetic-key",payload,100);
      assert.equal(result.success,false);assert.equal(result.error,expected);assert.equal(result.uncertain,uncertain);
      assert.equal(result.usage,null);assert.equal(calls,1);
    }
    let calls=0;
    globalThis.fetch=async(_url,options)=>{calls++;return new Promise((_resolve,reject)=>options.signal.addEventListener("abort",()=>reject(Error("timeout")),{once:true}));};
    const timedOut=await requestAssistantResponses("synthetic-key",payload,10);
    assert.equal(timedOut.error,"TIMEOUT");assert.equal(timedOut.uncertain,true);assert.equal(calls,1);
  } finally {globalThis.fetch=original;}
});
