import assert from "node:assert/strict";
import test from "node:test";
import { createQrAuthRequestStorage } from "./qr-auth-request-storage.ts";

const key = "qr-order-auth:fixture";
const original = { requestId: "request-a", cartSnapshot: "cart" };
const updated = { ...original, attemptId: "attempt-a" };

test("QR authentication retains a request in memory when persistence is denied", () => {
  const values = new Map([[key, JSON.stringify(original)]]);
  const denied = () => { throw new DOMException("Storage denied", "QuotaExceededError"); };
  const storage = createQrAuthRequestStorage(() => ({
    getItem: item => values.get(item) ?? null,
    setItem: denied,
    removeItem: denied,
  }));

  assert.deepEqual(storage.read(key), original);
  storage.write(key, updated);
  assert.deepEqual(storage.read(key), updated);
  storage.write(key, null);
  assert.equal(storage.read(key), null, "a failed removal must not return the stale persisted request");
});

test("QR authentication reads other tabs' saved requests and falls back to the last value if reading fails", () => {
  const values = new Map();
  let blocked = false;
  const storage = createQrAuthRequestStorage(() => {
    if (blocked) throw new DOMException("Storage unavailable", "SecurityError");
    return {
      getItem: item => values.get(item) ?? null,
      setItem: (item, value) => values.set(item, value),
      removeItem: item => values.delete(item),
    };
  });

  storage.write(key, original);
  assert.equal(values.get(key), JSON.stringify(original));
  values.set(key, JSON.stringify(updated));
  assert.deepEqual(storage.read(key), updated);
  blocked = true;
  assert.deepEqual(storage.read(key), updated);
  assert.equal(storage.read("other-table"), null);
});
