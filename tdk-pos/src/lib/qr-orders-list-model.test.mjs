import assert from "node:assert/strict";
import test from "node:test";
import { qrOrderIssuedTimeLabel, qrOrderPeopleLabel, qrOrderPeople, qrPendingOrderTotals, sortQrOrderTables } from "./qr-orders-list-model.ts";

const item = (tableId, issuedAt, overrides = {}) => ({
  tableId, tableNo: String(tableId), issuedAt, adultCount: null, babyCount: null,
  hasActiveQrToken: true, hasPendingQrOrder: false, ...overrides,
});

test("QR tables are ordered by token issuance time, removing expired idle tokens but retaining pending orders", () => {
  assert.deepEqual(sortQrOrderTables([
    item(3, "2026-11-18 17:35:00"),
    item(2, "2026-11-18 17:30:00", { hasActiveQrToken: false }),
    item(4, "2026-11-18 17:20:00", { hasActiveQrToken: false, hasPendingQrOrder: true }),
    item(1, "2026-11-18 17:30:00"),
  ]).map(row => row.tableId), [4, 1, 3]);
});

test("registered counts distinguish zeros and missing values", () => {
  assert.equal(qrOrderPeopleLabel(null, null), "인원 미입력");
  assert.equal(qrOrderPeopleLabel(0, 0), "");
  assert.equal(qrOrderPeopleLabel(2, 0), "성인 2");
  assert.equal(qrOrderPeopleLabel(2, 1), "성인 2 · 아동 1");
  assert.equal(qrOrderPeopleLabel(0, 2), "아동 2");
  assert.equal(qrOrderPeople({adult:0,child:0,source:"STAFF"},{adult:2,child:1}).origin, "CONFIRMED");
  assert.deepEqual(qrOrderPeople({adult:0,child:0,source:"UNSET"},{adult:2,child:0}), {adult:2,child:0,origin:"PENDING"});
  assert.equal(qrOrderPeople(null,{adult:null,child:null}).origin, "UNSPECIFIED");
});

test("issuance time label uses the stored table-local time", () => {
  assert.equal(qrOrderIssuedTimeLabel("2026-11-18 17:30:00"), "17:30");
  assert.equal(qrOrderIssuedTimeLabel("invalid"), "--:--");
});

test("pending order amounts add per table and follow the latest order list", () => {
  const orders = [{ tableId: 1, totalAmount: "24000.00" }, { tableId: 1, totalAmount: "3000.00" },
    { tableId: 2, totalAmount: "4000.00" }];
  assert.equal(qrPendingOrderTotals(orders).get(1), 27000);
  assert.equal(qrPendingOrderTotals(orders.slice(1)).get(1), 3000);
  assert.equal(qrPendingOrderTotals(orders.slice(2)).has(1), false);
  assert.equal(qrPendingOrderTotals(orders).get(2), 4000);
});
