import assert from "node:assert/strict";
import test from "node:test";
import { checkoutDisplayCustomer } from "./checkout-display-customer.ts";

const member = (customerId, legacyName = null) => ({ customerId, legacyName });

test("single visit uses its customer ID or a trimmed legacy name", () => {
  assert.deepEqual(checkoutDisplayCustomer([member(100)], false), { customerId: 100 });
  assert.deepEqual(checkoutDisplayCustomer([member(null, "  숨비페이스 ")], false), { name: "숨비페이스" });
  assert.equal(checkoutDisplayCustomer([member(null, "  ")], false), null);
});

test("two or more party members must share one customer ID", () => {
  for (const count of [2, 3]) {
    assert.deepEqual(checkoutDisplayCustomer(Array.from({ length: count }, () => member(100)), true), { customerId: 100 });
  }
});

test("different IDs, missing members' customers and unidentified names never qualify", () => {
  for (const sessions of [
    [member(100, "숨비페이스"), member(205, "숨비페이스")],
    [member(100), member(null)],
    [member(100), member(100), member(205)],
    [member(null, "숨비페이스"), member(null, "숨비페이스")],
    [member(null), member(null)],
    [],
  ]) assert.equal(checkoutDisplayCustomer(sessions, true), null);
});

test("an explicit party customer takes priority over mixed member IDs", () => {
  const members = [member(100), member(205), member(null)];
  assert.deepEqual(checkoutDisplayCustomer(members, true, 300), { customerId: 300 });
  assert.equal(checkoutDisplayCustomer(members, true, null), null);
  assert.deepEqual(checkoutDisplayCustomer([member(100)], false, 300), { customerId: 100 });
});
