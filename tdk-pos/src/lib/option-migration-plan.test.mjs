import test from "node:test";
import assert from "node:assert/strict";
import { planEquivalentOptions } from "./option-migration-plan.ts";

const original = { groupId: 3, title: "맵기", minSelect: 1, maxSelect: 1, required: 1, active: 1,
  sortOrder: 0, defaultIndex: 0, translations: [], options: [
    { name: "순한맛", qrDescription: "안내", kitchenDescription: "조리 지시", priceDelta: "0.00", active: 1, sortOrder: 10, linkedMenuId: null, translations: [] },
    { name: "매운맛", qrDescription: "", kitchenDescription: "매운 양념", priceDelta: "0.00", active: 1, sortOrder: 20, linkedMenuId: null, translations: [] },
  ] };
const copy = (id) => ({ ...structuredClone(original), groupId: id });

test("only identical configurations are proposed for consolidation, in stable ID order", () => {
  assert.deepEqual(planEquivalentOptions([copy(9), copy(3)]), [[3, 9]]);
});
test("different default, order, kitchen instructions or customer descriptions remain separate", () => {
  const a = copy(4); a.defaultIndex = 1;
  const b = copy(5); b.options[0].kitchenDescription = "다른 조리 지시";
  const c = copy(6); c.options[0].qrDescription = "다른 안내";
  const d = copy(7); d.options.reverse();
  assert.deepEqual(planEquivalentOptions([copy(3), a, b, c, d]), [[3], [4], [5], [6], [7]]);
});
test("translation text and source state must match to avoid losing existing work", () => {
  const a = copy(4); a.options[0].translations.push({ field: "name", locale: "en", text: "Mild", sourceHash: "hash", sourceKind: "FIELD_KO", manuallyEdited: 1 });
  const b = structuredClone(a); b.groupId = 5; b.options[0].translations[0].sourceHash = null;
  assert.deepEqual(planEquivalentOptions([copy(3), a, b]), [[3], [4], [5]]);
});
