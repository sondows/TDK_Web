import assert from "node:assert/strict";
import test from "node:test";
import { posPromotionDiscountLabels } from "./pos-promotion-discount-labels.ts";

test("shows the server-confirmed name for a single applied promotion", () => {
  assert.deepEqual(posPromotionDiscountLabels([{ name: "도시락김 2+1", discount: 1000 }]), [
    "도시락김 2+1 행사 할인",
  ]);
});

test("shows each distinct applied promotion once across price buckets", () => {
  assert.deepEqual(posPromotionDiscountLabels([
    { name: "도시락김 2+1", discount: 1000 },
    { name: "도시락김 2+1", discount: 500 },
    { name: "계란말이 행사 할인", discount: 1500 },
  ]), ["도시락김 2+1 행사 할인", "계란말이 행사 할인"]);
});

test("omits unapplied rules with no confirmed discount", () => {
  assert.deepEqual(posPromotionDiscountLabels([
    { name: "도시락김 2+1", discount: 0 },
    { name: "계란말이", discount: -100 },
  ]), []);
});
