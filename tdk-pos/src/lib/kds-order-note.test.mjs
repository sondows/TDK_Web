import assert from "node:assert/strict";
import { test } from "node:test";
import { customerFacingKdsOrderNote } from "./kds-model.ts";

test("hides an internal POS request marker while preserving its idempotency value", () => {
  assert.equal(customerFacingKdsOrderNote(`tdk-order-request:${"a".repeat(32)}:${"b".repeat(64)}`), null);
  assert.equal(customerFacingKdsOrderNote(`tdk-order-request:12345678-1234-1234-1234-123456789abc:${"b".repeat(64)}`), null);
});

test("preserves actual customer notes including long and id-looking text", () => {
  for (const note of ["덜 맵게 해주세요", "국물 많이 주세요", `tdk-order-request:${"a".repeat(32)}`, "주문 전에 요청"])
    assert.equal(customerFacingKdsOrderNote(note), note);
});

test("hides empty notes and preserves unrelated legacy order notes", () => {
  for (const note of [null, "", "  "]) assert.equal(customerFacingKdsOrderNote(note), null);
  assert.equal(customerFacingKdsOrderNote("기존 요청사항"), "기존 요청사항");
});
