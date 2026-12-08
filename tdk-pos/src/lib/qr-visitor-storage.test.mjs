import test from "node:test";
import assert from "node:assert/strict";
import { isQrVisitorCounts, parseQrVisitorCounts } from "./qr-visitor-storage.ts";

test("QR 방문 인원의 NULL과 0 및 정수 범위를 구분한다", () => {
  const pair = (visitorAdultCount, visitorChildCount) => ({ visitorAdultCount, visitorChildCount });
  for (const value of [pair(null, null), pair(2, 0), pair(0, 2), pair(3, 2)]) assert.equal(isQrVisitorCounts(value), true);
  for (const value of [pair(null, 0), pair(0, null), pair(-1, 0), pair(1.5, 0), pair(0x100000000, 0)]) assert.equal(isQrVisitorCounts(value), false);
});

test("명시된 방문 인원은 0~99 정수 쌍이고 합계가 양수여야 한다", () => {
  assert.deepEqual(parseQrVisitorCounts({ visitorAdultCount: 0, visitorChildCount: 2 }), { visitorAdultCount: 0, visitorChildCount: 2 });
  for (const value of [null, {}, { visitorAdultCount: 0, visitorChildCount: 0 }, { visitorAdultCount: "2", visitorChildCount: 0 }, { visitorAdultCount: 100, visitorChildCount: 0 }, { visitorAdultCount: 1, visitorChildCount: 0.5 }]) assert.equal(parseQrVisitorCounts(value), null);
});
