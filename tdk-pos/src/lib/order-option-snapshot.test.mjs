import test from "node:test";
import assert from "node:assert/strict";
import { parseOrderOptionSnapshot, savedOptionName } from "./order-option-snapshot.ts";

test("a submitted option name survives later edits", () => {
  assert.equal(savedOptionName("주문 당시 선택"), "주문 당시 선택");
});

test("complete option snapshots preserve customer and kitchen descriptions separately", () => {
  const snapshot = { version: 1, modifierGroupId: 4, modifierOptionId: 7, groupName: "맵기", minSelect: 1, maxSelect: 1, isRequired: true,
    optionName: "순한맛", qrDescription: "고객 안내", kitchenDescription: "조리 지시", priceDelta: "0.00", source: "OPTION", linkedMenuId: null };
  assert.deepEqual(parseOrderOptionSnapshot(snapshot), snapshot);
  assert.equal(parseOrderOptionSnapshot({ ...snapshot, kitchenDescription: undefined }), null);
  assert.equal(parseOrderOptionSnapshot({ ...snapshot, modifierOptionId: 0 }), null);
  assert.equal(parseOrderOptionSnapshot({ ...snapshot, priceDelta: "free" }), null);
  assert.equal(parseOrderOptionSnapshot({ ...snapshot, source: "MENU_ADDON" }), null);
});
test("a missing historical name cannot be reconstructed from the current option", () => {
  assert.equal(savedOptionName(undefined), null);
  assert.equal(savedOptionName(null), null);
});
