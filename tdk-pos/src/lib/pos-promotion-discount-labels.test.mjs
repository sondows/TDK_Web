import assert from "node:assert/strict";
import test from "node:test";
import { posPromotionDiscountRows } from "./pos-promotion-discount-labels.ts";

test("keeps actual names and sums repeated buckets for each promotion", () => {
  assert.deepEqual(posPromotionDiscountRows([
    { promotionId: 1, name: "2+1할인", discount: 1000 },
    { promotionId: 1, name: "2+1할인", discount: 1000 },
    { promotionId: 2, name: "세트할인", discount: 1000 },
    { promotionId: 3, name: "행사 할인", discount: 0 },
  ]), [{ promotionId: 1, name: "2+1할인", amount: 2000 }, { promotionId: 2, name: "세트할인", amount: 1000 }]);
});

test("keeps separate promotions with the same name and ignores invalid amounts", () => {
  assert.deepEqual(posPromotionDiscountRows([{ promotionId: 1, name: "추천", discount: 100 },
    { promotionId: 2, name: "추천", discount: 200 }, { promotionId: 3, name: "", discount: 100 },
    { promotionId: 4, name: "기타", discount: -1 }]),
  [{ promotionId: 1, name: "추천", amount: 100 }, { promotionId: 2, name: "추천", amount: 200 }]);
});
