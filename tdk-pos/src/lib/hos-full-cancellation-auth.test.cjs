/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const Module = require("node:module");
const ts = require("typescript");

const originalLoad = Module._load;
const originalTs = require.extensions[".ts"];
let member = null;
let calls = 0;
Module._load = function(request, parent, isMain) {
  if (request === "server-only") return {};
  if (request === "@/lib/hos-auth") return { getCurrentHosStaff: async () => { calls++; return member; } };
  return originalLoad.call(this, request, parent, isMain);
};
require.extensions[".ts"] = (module, filename) => {
  const source = fs.readFileSync(filename, "utf8");
  module._compile(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
};
const { getHosFullCancellationActor } = require("./hos-full-cancellation-auth.ts");
Module._load = originalLoad;
if (originalTs) require.extensions[".ts"] = originalTs;
else delete require.extensions[".ts"];

test("returns the verified personal HOS identity without accepting client or POS identity", async () => {
  member = { staffId: 27, role: "STAFF" };
  assert.deepEqual(await getHosFullCancellationActor({ staffId: 1, source: "POS" }), { staffId: 27, source: "HOS" });
  member = { staffId: 28, role: "MANAGER" };
  assert.deepEqual(await getHosFullCancellationActor(), { staffId: 28, source: "HOS" });
  assert.equal(calls, 2);
});

test("rejects missing verified identities and invalid staff IDs", async () => {
  for (const candidate of [null, { staffId: 0 }, { staffId: NaN }]) {
    member = candidate;
    assert.equal(await getHosFullCancellationActor(), null);
  }
});
