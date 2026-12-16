import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("manual price management exposes official link and no automatic lookup button",async()=>{
  const source=await readFile(new URL("../src/app/admin/(protected)/ai/models/AiModelManagement.tsx",import.meta.url),"utf8");
  assert.match(source,/const officialPricing = "https:\/\/developers\.openai\.com\/api\/docs\/pricing"/);
  assert.match(source,/<a[^>]+href=\{officialPricing\}[^>]+target="_blank"/);
  assert.doesNotMatch(source,/action:\s*["']lookupOfficialPrices["']/);
});
