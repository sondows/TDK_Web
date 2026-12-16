import test from "node:test";
import assert from "node:assert/strict";
import { generateOpenAiText } from "../src/lib/openai-provider.ts";

test("an unknown runtime purpose is rejected before policy or transport", async () => {
  globalThis.__aiProviderTest = { policyAllowed: true, runtimeAvailable: true, translationModel: "mock-text" };
  const previous = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected transport"); };
  try {
    for (const purpose of ["ADMIN_TRANSLATION", "ADMIN_DESCRIPTION_GENERATION", "", "UNKNOWN"]) {
      const result = await generateOpenAiText({ purpose, instructions: "test", message: "test" });
      assert.equal(result.record.success, false); assert.equal(result.record.error, "SERVICE_DISABLED");
    }
    assert.equal(globalThis.__aiProviderTest.policyCalls ?? 0, 0); assert.equal(calls, 0);
  } finally { globalThis.fetch = previous; delete globalThis.__aiProviderTest; }
});

test("missing usage remains unknown and is not evidence of zero cost", async () => {
  globalThis.__aiProviderTest = { policyAllowed: true, runtimeAvailable: true };
  const previous = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ id: "resp_test", model: "mock-text", status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }] }); };
  try {
    const result = await generateOpenAiText({ purpose: "ORDER", instructions: "test", message: "test" });
    assert.equal(calls, 1); assert.equal(result.record.success, true); assert.equal(result.record.usage, null);
  } finally { globalThis.fetch = previous; delete globalThis.__aiProviderTest; }
});

test("customer purposes cannot send when budget safety is not ready", async () => {
  const previous = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected transport"); };
  try {
    for (const purpose of ["ORDER", "TRANSLATION"]) {
      globalThis.__aiProviderTest = { policyAllowed: true, runtimeAvailable: true, budgetEnforcementReady: false, translationModel: "mock-text" };
      const result = await generateOpenAiText({ purpose, instructions: "test", message: "test" });
      assert.equal(result.record.error, "SERVICE_DISABLED");
    }
    assert.equal(calls, 0);
  } finally { globalThis.fetch = previous; delete globalThis.__aiProviderTest; }
});

test("server-selected mock model requires the managed policy and sends one mocked Responses request", async () => {
  globalThis.__aiProviderTest = { policyAllowed:true, runtimeAvailable:true };
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++; assert.equal(url, "https://api.openai.com/v1/responses"); assert.equal(init.redirect, "error");
    const body = JSON.parse(init.body);
    assert.deepEqual(body, { model: "mock-text", instructions: "test instructions", input: "test input", max_output_tokens: 123, store: false, service_tier: "default" });
    return Response.json({ id: "resp_test", model: "mock-text", status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "mock result" }] }],
      usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15, input_tokens_details: { cached_tokens: 2 }, output_tokens_details: { reasoning_tokens: 3 } } }, { headers: { "x-request-id": "req_mock" } });
  };
  try {
    const response = await generateOpenAiText({ purpose: "ORDER", instructions: "test instructions", message: "test input" });
    assert.equal(calls, 1); assert.equal(response.text, "mock result");
    assert.deepEqual(response.record.usage, { input: 10, output: 5, total: 15, cachedInput: 2, reasoning: 3 });
    assert.equal(response.record.requestId, "req_mock"); assert.equal(response.record.responseId, "resp_test");
    assert.equal(response.record.success, true);
    assert.deepEqual(response.record.priceSnapshot, { modelRevision:4, priceVersion:71, inputUsd:"0.1", cachedInputUsd:"0.01",
      cacheStatus:"PRICED", outputUsd:"0.5", serviceTier:"default", conditions:"verified conditions", checkedAt:"2026-12-11T00:00:00.000Z" });
    const blocked = await generateOpenAiText({ purpose: "TRANSLATION", instructions: "test", message: "test" });
    assert.equal(blocked.record.error, "MODEL_UNAVAILABLE"); assert.equal(calls, 1);
    assert.equal(globalThis.__aiProviderTest.policyCalls, 1);
    globalThis.__aiProviderTest.policyAllowed = false;
    const unsafe = await generateOpenAiText({ purpose:"ORDER", instructions:"test", message:"test" });
    assert.equal(unsafe.record.error, "MODEL_UNAVAILABLE"); assert.equal(calls, 1);
    globalThis.__aiProviderTest.policyAllowed = true;
    globalThis.__aiProviderTest.runtimeAvailable = false;
    const disabled = await generateOpenAiText({ purpose:"ORDER", instructions:"test", message:"test" });
    assert.equal(disabled.record.error, "SERVICE_DISABLED"); assert.equal(calls, 1);
  } finally { globalThis.fetch = original; delete globalThis.__aiProviderTest; }
});

test("policy transaction finishes while the mocked external response is pending", async () => {
  globalThis.__aiProviderTest = { policyAllowed:true, runtimeAvailable:true };
  const original = globalThis.fetch;
  let release, started;
  const startedPromise = new Promise(resolve => { started = resolve; });
  globalThis.fetch = () => { assert.equal(globalThis.__aiProviderTest.transactionFinished,true,"Transport must start after commit");started(); return new Promise(resolve => { release = resolve; }); };
  try {
    const call = generateOpenAiText({ purpose:"ORDER", instructions:"test", message:"test" });
    await startedPromise;
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(globalThis.__aiProviderTest.transactionFinished, true);
    release(Response.json({ id:"resp_test", model:"mock-text", status:"completed", output:[{type:"message",content:[{type:"output_text",text:"ok"}]}] }));
    assert.equal((await call).record.success, true);
  } finally { globalThis.fetch = original; delete globalThis.__aiProviderTest; }
});

test("a failed approval commit never starts external transport",async()=>{
  globalThis.__aiProviderTest={policyAllowed:true,runtimeAvailable:true,failCommit:true};
  const previous=globalThis.fetch;let calls=0;
  globalThis.fetch=async()=>{calls++;return Response.json({id:"resp_test",model:"mock-text",status:"completed",output:[{type:"message",content:[{type:"output_text",text:"ok"}]}]});};
  try {
    const result=await generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"});
    assert.equal(result.record.success,false);assert.equal(result.record.priceSnapshot,null);assert.equal(calls,0);
  } finally {globalThis.fetch=previous;delete globalThis.__aiProviderTest;}
});

test("a failed policy query never starts external transport",async()=>{
  globalThis.__aiProviderTest={policyAllowed:true,runtimeAvailable:true,failPolicy:true};
  const previous=globalThis.fetch;let calls=0;
  globalThis.fetch=async()=>{calls++;return Response.json({});};
  try {
    const result=await generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"});
    assert.equal(result.record.success,false);assert.equal(result.record.priceSnapshot,null);assert.equal(calls,0);
  } finally {globalThis.fetch=previous;delete globalThis.__aiProviderTest;}
});

test("a policy change after authorization affects the next request",async()=>{
  globalThis.__aiProviderTest={policyAllowed:true,runtimeAvailable:true,afterCommit:async()=>{globalThis.__aiProviderTest.policyAllowed=false;}};
  const previous=globalThis.fetch;let calls=0;
  globalThis.fetch=async()=>{calls++;return Response.json({id:"resp_test",model:"mock-text",status:"completed",output:[{type:"message",content:[{type:"output_text",text:"ok"}]}]});};
  try {
    const first=await generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"});
    assert.equal(first.record.success,true);assert.equal(calls,1);
    const next=await generateOpenAiText({purpose:"ORDER",instructions:"test",message:"test"});
    assert.equal(next.record.success,false);assert.equal(calls,1);
  } finally {globalThis.fetch=previous;delete globalThis.__aiProviderTest;}
});
