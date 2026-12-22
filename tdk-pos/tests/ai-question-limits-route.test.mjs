import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const compile = file => ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const model = {}; runInNewContext(compile("../src/lib/ai-question-limit-model.ts"), { exports: model, Number, JSON, Error });
const code = compile("../src/app/api/admin/ai/question-limits/route.ts");
function fixture({ denied = false, same = true, conflict = false } = {}) {
  const calls = [];
  const mocks = {
    "@/lib/admin-auth": { requireOwnerSecurityAccess: async () => denied ? Response.json({}, { status: 403 }) : null, getCurrentAdminStaff: async () => ({ staffId: 12 }) },
    "@/lib/host-access": { hasVerifiedExternalHttpsIngress: () => true, hasVerifiedLocalDevelopmentIngress: () => false },
    "@/lib/kds-device": { isSameOriginRequest: () => same },
    "@/lib/ai-question-limit-model": model,
    "@/lib/ai-question-limits": { getQuestionLimits: async () => ({ revision: 0, daily: null, session: null }), getQuestionDailyStatus: async () => ({ used: 0, limit: null, remaining: null }), saveQuestionLimits: async (...args) => { if (conflict) throw new Error("QUESTION_LIMIT_CONFLICT"); calls.push(args); } },
  };
  const api = {}; runInNewContext(code, { exports: api, require: key => mocks[key], Response, URL, Number, Error });
  return { api, calls, request: body => new Request("https://example.test/", { method: "PUT", headers: { origin: "https://example.test" }, body: JSON.stringify(body) }) };
}
test("owner and same origin are required before a write", async () => {
  for (const options of [{ denied: true }, { same: false }]) { const f = fixture(options); assert.equal((await f.api.PUT(f.request({ revision: 0, daily: 1, session: 2 }))).status, 403); assert.equal(f.calls.length, 0); }
});
test("invalid settings fail, revisions conflict, valid values show no enforcement", async () => {
  const f = fixture();
  assert.equal((await f.api.PUT(f.request({ revision: 0, daily: -1, session: 2 }))).status, 400);
  assert.equal((await f.api.PUT(f.request({ revision: 0, daily: 0, session: null }))).status, 200);
  assert.equal(f.calls[0][1], 12);
  assert.equal((await (await f.api.GET()).json()).enforcement, "NOT_ENFORCED");
  const c = fixture({ conflict: true }); assert.equal((await c.api.PUT(c.request({ revision: 0, daily: 1, session: 2 }))).status, 409);
});
