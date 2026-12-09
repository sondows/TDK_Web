import assert from "node:assert/strict";
import test from "node:test";
import { createQrFanCommandCoordinator } from "./qr-fan-command-coordinator.ts";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => { resolve = resolvePromise; reject = rejectPromise; });
  return { promise, resolve, reject };
}

function makeCoordinator(send) {
  const optimistic = [];
  const confirmed = [];
  const errors = [];
  const busy = [];
  const coordinator = createQrFanCommandCoordinator({ send,
    onOptimisticStateChange: state => optimistic.push(state),
    onConfirmedStateChange: state => confirmed.push(state),
    onError: error => errors.push(error), onBusyChange: state => busy.push(state) });
  return { coordinator, optimistic, confirmed, errors, busy };
}

test("selection updates immediately while the mocked device request is still pending", async () => {
  const request = deferred();
  const sent = [];
  const state = makeCoordinator(value => { sent.push(value); return request.promise; });
  state.coordinator.observe("off");

  assert.equal(state.coordinator.select("on"), true);
  assert.deepEqual(state.optimistic, ["on"]);
  assert.deepEqual(sent, ["on"]);
  assert.equal(state.coordinator.select("on"), false);
  assert.equal(state.coordinator.isBusy(), true);
  assert.equal(state.coordinator.observe("off"), false);

  request.resolve("on");
  await state.coordinator.whenIdle();
  assert.deepEqual(state.confirmed, ["on"]);
  assert.deepEqual(state.optimistic, ["on", null]);
  assert.deepEqual(state.errors, [null]);
  assert.deepEqual(state.busy, [true, false]);
});

test("opposite state waits for the active request and latest repeated selection is coalesced", async () => {
  const first = deferred();
  const sent = [];
  const state = makeCoordinator(value => { sent.push(value); return first.promise; });
  state.coordinator.observe("off");
  state.coordinator.select("on");
  state.coordinator.select("off");
  state.coordinator.select("on");
  assert.deepEqual(sent, ["on"]);
  assert.deepEqual(state.optimistic, ["on", "off", "on"]);

  first.resolve("on");
  await state.coordinator.whenIdle();
  assert.deepEqual(sent, ["on"], "the final target already confirmed by the active request is not sent twice");
  assert.deepEqual(state.confirmed, ["on"]);
  assert.equal(state.coordinator.isBusy(), false);
});

test("a queued opposite state is sent only after the first state is confirmed", async () => {
  const first = deferred();
  const second = deferred();
  const sent = [];
  const state = makeCoordinator(value => { sent.push(value); return sent.length === 1 ? first.promise : second.promise; });
  state.coordinator.observe("off");
  state.coordinator.select("on");
  state.coordinator.select("off");
  first.resolve("on");
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(sent, ["on", "off"]);

  second.resolve("off");
  await state.coordinator.whenIdle();
  assert.deepEqual(state.confirmed, ["on", "off"]);
  assert.deepEqual(state.optimistic, ["on", "off", null]);
});

test("command failure rolls back the optimistic state and reports the error", async () => {
  const failure = new Error("mock control failure");
  const state = makeCoordinator(async () => { throw failure; });
  state.coordinator.observe("off");
  state.coordinator.select("on");
  await state.coordinator.whenIdle();
  assert.deepEqual(state.optimistic, ["on", null]);
  assert.deepEqual(state.confirmed, []);
  assert.deepEqual(state.errors, [failure]);
});
