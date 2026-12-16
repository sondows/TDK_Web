import test from "node:test";
import assert from "node:assert/strict";
import { openAiCostsPath, parseOpenAiCostsPage } from "../src/lib/openai-costs-model.ts";

const page = () => ({ object: "page", has_more: false, next_page: null, data: [{ object: "bucket", start_time: 100, end_time: 200, results: [{ project_id: "proj_test", amount: { value: 0.25, currency: "usd" } }] }] });
test("project-scoped complete costs response converts to exact nanodollars", () => assert.equal(parseOpenAiCostsPage(page(), "proj_test", 100, 200), "250000000"));
test("cost request includes explicit period and project without credentials", () => {
  const path = openAiCostsPath("proj_test", 100, 200), url = new URL(path, "https://api.openai.com");
  assert.equal(url.pathname, "/v1/organization/costs"); assert.equal(url.searchParams.get("start_time"), "100");
  assert.equal(url.searchParams.get("end_time"), "200"); assert.equal(url.searchParams.get("project_ids[]"), "proj_test");
  assert.throws(() => openAiCostsPath("", 100, 200));
});
test("missing page, scope, currency and unsupported precision are not zero", () => {
  for (const change of [p => { p.has_more = true; }, p => { p.data[0].results[0].project_id = "proj_other"; }, p => { p.data[0].results[0].amount.currency = "krw"; }, p => { p.data[0].results[0].amount.value = 0.0000000001; }, p => { p.data[0].start_time = 99; }, p=>{p.data=[];}, p=>{p.data.push(structuredClone(p.data[0]));}]) {
    const p = page(); change(p); assert.throws(() => parseOpenAiCostsPage(p, "proj_test", 100, 200));
  }
});
