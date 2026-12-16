import test from "node:test";
import assert from "node:assert/strict";
import { canRequestQrPromotionPreview, mapQrPromotionDiscounts, previewIncrementalQrApprovalPromotions, qrPromotionRequestKey } from "./qr-promotion-preview-model.ts";

const discount = { promotionId: 8, menuId: 12, name: "김 할인 행사", unitPrice: 1000, amount: 1000 };

test("preview waits for a verified table and unambiguous visit, while entrance remains public", () => {
  assert.equal(canRequestQrPromotionPreview("table", 1, "new", "checking", 1), false);
  assert.equal(canRequestQrPromotionPreview("table", 1, "new", "invalid", 1), false);
  assert.equal(canRequestQrPromotionPreview("table", null, "new", "valid", 1), false);
  assert.equal(canRequestQrPromotionPreview("table", 1, null, "valid", 1), false);
  assert.equal(canRequestQrPromotionPreview("table", 1, "conflict", "valid", 1), false);
  assert.equal(canRequestQrPromotionPreview("table", 1, "new", "valid", 0), false);
  assert.equal(canRequestQrPromotionPreview("table", 1, "new", "valid", 1), true);
  assert.equal(canRequestQrPromotionPreview("table", 1, "42", "valid", 1), true);
  assert.equal(canRequestQrPromotionPreview("table", 1, "42", "valid", 2, true), false);
  assert.equal(canRequestQrPromotionPreview("entrance", null, null, "checking", 1), true);
  assert.equal(canRequestQrPromotionPreview("entrance", null, null, "checking", 0), false);
});

test("maps only unambiguous menu and unit-price discounts to a single cart line", () => {
  const result = mapQrPromotionDiscounts([{ menuId: 12, unitPrice: 1000 }, { menuId: 13, unitPrice: 2000 }], [discount]);
  assert.deepEqual(result.byLine.get(0), [discount]);
  assert.deepEqual(result.unassigned, []);
});

test("keeps discounts unassigned when option lines share a menu and unit price", () => {
  const result = mapQrPromotionDiscounts([{ menuId: 12, unitPrice: 1000 }, { menuId: 12, unitPrice: 1000 }], [discount]);
  assert.equal(result.byLine.size, 0);
  assert.deepEqual(result.unassigned, [discount]);
});

test("request identity isolates table changes and entrance mode", () => {
  const cart = [{ menuId: 12, qty: 3, options: [] }];
  assert.notEqual(qrPromotionRequestKey("table", 1, "visit-a", cart), qrPromotionRequestKey("table", 2, "visit-a", cart));
  assert.notEqual(qrPromotionRequestKey("table", 1, "visit-a", cart), qrPromotionRequestKey("table", 1, "visit-b", cart));
  assert.notEqual(qrPromotionRequestKey("entrance", null, null, cart), qrPromotionRequestKey("table", 1, "visit-a", cart));
});

test("allocates only the marginal promotion discount to each pending order in a session", async () => {
  const sale = quantity => ({ menuId: 12, quantity, unitPrice: 1000 });
  const preview = async sales => {
    const totalQuantity = sales.reduce((sum, row) => sum + row.quantity, 0);
    const amount = Math.floor(totalQuantity / 3) * 1000;
    return amount ? [{ promotionId: 8, menuId: 12, name: "김 할인 행사", unitPrice: 1000, additionalDiscount: amount }] : [];
  };
  const first = await previewIncrementalQrApprovalPromotions(preview, [], [sale(2)]);
  const second = await previewIncrementalQrApprovalPromotions(preview, [sale(2)], [sale(1)]);
  const third = await previewIncrementalQrApprovalPromotions(preview, [sale(2), sale(1)], [sale(3)]);
  assert.deepEqual(first, []);
  assert.equal(second[0].additionalDiscount, 1000);
  assert.equal(third[0].additionalDiscount, 1000);
});
