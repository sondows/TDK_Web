import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { canonicalRequestDigest, dispatchBinding, isDispatchDigest, scopedIdempotencyHash } from "../src/lib/ai-dispatch-fingerprint.ts";
import { classifyAiCallPurpose } from "../src/lib/ai-call-purpose.ts";
import { parseModelUsd } from "../src/lib/ai-model-policy.ts";

const digest = char => char.repeat(64);
const input = { subjectHash: digest("a"), idempotencyHash: digest("b"), requestDigest: digest("c"), purpose: "ORDER", modelId: "synthetic", priceVersion: 1, inputTokenBound: 100, outputTokenBound: 20 };
test("canonical payload and subject-scoped request fingerprint", () => {
  assert.equal(canonicalRequestDigest({ b: 2, a: { z: 1, y: true } }), canonicalRequestDigest({ a: { y: true, z: 1 }, b: 2 }));
  assert.notEqual(canonicalRequestDigest({ a: 1 }), canonicalRequestDigest({ a: 2 }));
  assert.throws(() => canonicalRequestDigest({ api_key: "secret" }), /INVALID_REQUEST_PAYLOAD/);
  assert.throws(() => canonicalRequestDigest({ x: NaN }), /INVALID_REQUEST_PAYLOAD/);
  const first = dispatchBinding(input);
  assert.deepEqual(first, dispatchBinding(input));
  assert.notEqual(first.fingerprint, dispatchBinding({ ...input, requestDigest: digest("d") }).fingerprint);
  assert.notEqual(first.idempotencyHash, dispatchBinding({ ...input, subjectHash: digest("d") }).idempotencyHash);
  assert.throws(() => dispatchBinding({ ...input, requestDigest: "bad" }));
});

const code = ts.transpileModule(readFileSync(new URL("../src/lib/ai-dispatch-claim.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture(nodeEnv = "test") {
  const reservationTable = { requestId: "requestId", status: "status", transportState: "transportState" }, requestTable = { requestId: "requestId", idempotencyHash: "idempotencyHash" };
  const context = { modelId: "synthetic", keyGeneration: 1, priceVersion: 1, modelRevision: 0, outputTokenBound: 20, inputUsd: "1", outputUsd: "2", cachedInputUsd: "0.5", cacheStatus: "PRICED", chargesVerified: true };
  let reservation = { requestId: "11111111-1111-4111-8111-111111111111", actorStaffId: null, purpose: "ORDER", area: "CUSTOMER", status: "RESERVED", transportState: "NOT_SENT", ...context };
  let request = { requestId: reservation.requestId, ...dispatchBinding(input), state: "RESERVED", cachedInputUsd: "0.5", cacheStatus: "PRICED", chargesVerified: 1 }, queue = Promise.resolve(), fail = false;
  const db = { transaction(fn) {
    const job = queue.then(async () => {
      const a = structuredClone(reservation), b = structuredClone(request);
      const tx = {
        select: () => ({ from: table => ({ where: () => ({ for: async () => [table === reservationTable ? a : b] }) }) }),
        update: table => ({ set: value => ({ where: async () => { if (fail && table === requestTable) throw Error("INJECTED"); Object.assign(table === reservationTable ? a : b, value); } }) }),
      };
      const result = await fn(tx); reservation = a; request = b; return result;
    });
    queue = job.catch(() => {}); return job;
  } };
  const mocks = { "server-only": {}, "drizzle-orm": { eq: (...v) => v, and: (...v) => v }, "@/db": { db }, "@/db/schema": { aiCostReservations: reservationTable, aiDispatchRequests: requestTable }, "@/lib/ai-call-purpose": { classifyAiCallPurpose }, "@/lib/ai-dispatch-fingerprint": { isDispatchDigest, scopedIdempotencyHash }, "@/lib/ai-cost-reservation-context": { getCustomerCostContext: async () => context }, "@/lib/ai-model-policy": { parseModelUsd } };
  const exports = {}; runInNewContext(code, { exports, require: name => mocks[name], Error, Date, process: { env: { NODE_ENV: nodeEnv } } });
  const claim = { requestId: reservation.requestId, subjectHash: input.subjectHash, fingerprint: request.fingerprint, purpose: "ORDER", actorStaffId: null };
  return { api: exports, claim, context, state: () => ({ reservation, request }), fail: () => { fail = true; }, released: () => { reservation.status = "RELEASED"; } };
}
test("only one mock transaction claims; unknown transport blocks release", async () => {
  const f = fixture();
  const results = await Promise.all([f.api.acquireAiDispatch(f.claim), f.api.acquireAiDispatch(f.claim)]);
  assert.equal(results.filter(result => result.acquired).length, 1);
  assert.equal(f.state().reservation.transportState, "UNKNOWN");
  assert.equal(f.state().request.state, "DISPATCHING");
  assert.equal((await f.api.acquireAiDispatch(f.claim)).acquired, false);
});
test("changed model, key, price, rates and token limit block a new claim", async () => {
  for (const [key, value] of [["modelId", "other"], ["keyGeneration", 2], ["priceVersion", 2], ["modelRevision", 1], ["inputUsd", "3"], ["cachedInputUsd", "0.6"], ["outputTokenBound", 21], ["chargesVerified", false]]) {
    const f = fixture(); f.context[key] = value;
    await assert.rejects(f.api.acquireAiDispatch(f.claim), /DISPATCH_POLICY_CHANGED/);
    assert.equal(f.state().reservation.transportState, "NOT_SENT");
  }
});
test("production dispatch remains blocked even with supplied identity", async () => {
  const f = fixture("production");
  await assert.rejects(f.api.acquireAiDispatch(f.claim), /DISPATCH_AUTHORIZATION_NOT_READY/);
  assert.equal(f.state().reservation.transportState, "NOT_SENT");
});
test("subject and fingerprint conflicts deny access; released reservations cannot claim", async () => {
  const f = fixture();
  await assert.rejects(f.api.acquireAiDispatch({ ...f.claim, subjectHash: digest("d") }), /NOT_FOUND_OR_DENIED/);
  await assert.rejects(f.api.acquireAiDispatch({ ...f.claim, fingerprint: digest("d") }), /CONFLICT/);
  f.released(); assert.equal((await f.api.acquireAiDispatch(f.claim)).acquired, false);
});
test("failure after reservation update rolls the mock transaction back", async () => {
  const f = fixture(); f.fail();
  await assert.rejects(f.api.acquireAiDispatch(f.claim), /INJECTED/);
  assert.equal(f.state().reservation.transportState, "NOT_SENT");
  assert.equal(f.state().request.state, "RESERVED");
});
