import test from "node:test";
import assert from "node:assert/strict";
import { parseQrMenuTitleLabel, parseQrMenuTitleLabelPatch } from "./qr-menu-title-label.ts";

test("menu title label validates text and palette while preserving omitted settings", () => {
  assert.equal(parseQrMenuTitleLabel(undefined), undefined);
  assert.deepEqual(parseQrMenuTitleLabel({ enabled: false, text: "  신메뉴  ", color: "#237B45" }),
    { enabled: false, text: "신메뉴", color: "#237B45" });
  assert.equal(parseQrMenuTitleLabel({ enabled: true, text: "가".repeat(31), color: "#D32F2F" }), null);
  assert.equal(parseQrMenuTitleLabel({ enabled: true, text: "줄\n바꿈", color: "#D32F2F" }), null);
  assert.equal(parseQrMenuTitleLabel({ enabled: true, text: "안내", color: "red" }), null);
  assert.equal(parseQrMenuTitleLabel({ enabled: "true", text: "안내", color: "#D32F2F" }), null);
});

test("partial updates validate only supplied fields and distinguish omission", () => {
  assert.equal(parseQrMenuTitleLabelPatch(undefined), undefined);
  assert.deepEqual(parseQrMenuTitleLabelPatch({ enabled: false }), { enabled: false });
  assert.deepEqual(parseQrMenuTitleLabelPatch({ text: "  안내  " }), { text: "안내" });
  assert.deepEqual(parseQrMenuTitleLabelPatch({ color: "#2563EB" }), { color: "#2563EB" });
  assert.equal(parseQrMenuTitleLabelPatch({ text: "a\nb" }), null);
  assert.equal(parseQrMenuTitleLabelPatch({ color: "#000000" }), null);
  assert.equal(parseQrMenuTitleLabelPatch({ bogus: 1 }), null);
});
