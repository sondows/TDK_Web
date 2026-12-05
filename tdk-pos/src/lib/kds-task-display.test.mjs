import assert from "node:assert/strict";
import test from "node:test";
import { elapsedMinutes, kdsTaskElapsedLabel, kdsTaskStatusLabel } from "./kds-task-display.ts";

// Frozen reference of the removed client implementation for equivalence checks.
const originalElapsedMinutes = (from, now) => Math.max(0, Math.floor((now - from) / 60_000));

test("shared elapsed minutes preserve floor boundaries, future clamping and negative timestamps", () => {
  for (const [milliseconds, expected] of [
    [0, 0], [1000, 0], [59000, 0], [59999, 0], [60000, 1], [60001, 1],
    [61000, 1], [119000, 1], [119999, 1], [120000, 2], [300000, 5], [1800000, 30],
    [-1, 0], [-60000, 0],
  ]) {
    assert.equal(elapsedMinutes(0, milliseconds), expected);
    assert.equal(elapsedMinutes(0, milliseconds), originalElapsedMinutes(0, milliseconds));
  }
  assert.equal(elapsedMinutes(-120000, 0), 2);
  assert.equal(elapsedMinutes(-120000, -60000), 1);
  assert.equal(elapsedMinutes(1, 0), 0);
});

test("shared elapsed minutes keep legacy runtime coercion and nonfinite results without new validation", () => {
  for (const [from, now] of [
    [null, 60000], [undefined, 60000], [0, null], [0, undefined], [NaN, 0], [0, NaN],
    [Infinity, 0], [0, Infinity], [Infinity, Infinity], [-Infinity, 0], [-0, -0],
  ]) {
    assert.ok(Object.is(elapsedMinutes(from, now), originalElapsedMinutes(from, now)));
  }
  const failure = (calculate, args) => {
    try { calculate(...args); }
    catch (error) { return { name: error.name, message: error.message }; }
    assert.fail("expected invalid arithmetic to throw");
  };
  for (const args of [[0n, 60000n], [Symbol("from"), 60000]]) {
    assert.deepEqual(failure(elapsedMinutes, args), failure(originalElapsedMinutes, args));
  }
});

test("table and waiting/cooking labels retain corrected server time and completed-specific fallbacks", () => {
  const clientNow = 1700000000000, from = clientNow - 60000;
  for (const clockOffset of [-120001, -1000, 0, 1000, 120001]) {
    const serverNow = clientNow + clockOffset;
    const expected = originalElapsedMinutes(from, serverNow);
    assert.equal(elapsedMinutes(from, serverNow), expected);
    assert.equal(kdsTaskElapsedLabel({ cancelled: false, status: "WAITING", orderedAtMs: from }, serverNow), expected);
    assert.equal(kdsTaskElapsedLabel({ cancelled: false, status: "COOKING", startedAtMs: from }, serverNow), expected);
    assert.equal(kdsTaskElapsedLabel({ cancelled: false, status: "COOKING", startedAtMs: null }, serverNow), 0);
  }
  assert.equal(kdsTaskElapsedLabel({ cancelled: false, status: "DONE", completedAtMs: null }, clientNow), "—");
  assert.equal(kdsTaskElapsedLabel({ cancelled: false, status: "DONE", completedAtMs: clientNow - 61000 }, clientNow), 1);
  assert.equal(kdsTaskElapsedLabel({ cancelled: true, status: "COOKING" }, clientNow), "주문 취소");
  assert.equal(kdsTaskStatusLabel({ cancelled: false, status: "WAITING" }), "대기중");
  assert.equal(kdsTaskStatusLabel({ cancelled: false, status: "COOKING" }), "조리중");
  assert.equal(kdsTaskStatusLabel({ cancelled: false, status: "DONE" }), "조리완료");
});
