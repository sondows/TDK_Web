import assert from "node:assert/strict";
import test from "node:test";
import { isCurrentQrPromotionResponse, requestQrPromotionPreview } from "./qr-promotion-preview-request.ts";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers:{ "content-type":"application/json" } });
const cart = [{ menuId:1, qty:1, options:[] }];
const context = { tableId:7, qrSessionId:9, visitKey:"new" };

test("table preview sends same-origin cookies and classifies 401 without treating it as success", async () => {
  let request;
  const result = await requestQrPromotionPreview("table", cart, new AbortController().signal, context, async (url, options) => {
    request = { url, options }; return json({ success:false }, 401);
  });
  assert.equal(result.status, "unauthorized");
  assert.equal(request.options.credentials, "same-origin");
  assert.deepEqual(JSON.parse(request.options.body), { mode:"table", cart, context });
});

test("valid entrance and table responses are accepted; unexpected failures remain errors", async () => {
  const data = { success:true, subtotal:2000, discount:1000, expectedTotal:1000, discounts:[] };
  for (const mode of ["entrance", "table"]) {
    const result = await requestQrPromotionPreview(mode, cart, new AbortController().signal, context, async () => json(data));
    assert.equal(result.status, "ok"); assert.equal(result.data.expectedTotal, 1000);
  }
  await assert.rejects(requestQrPromotionPreview("entrance", cart, new AbortController().signal, context, async () => json({}, 401)), /401/);
  await assert.rejects(requestQrPromotionPreview("table", cart, new AbortController().signal, context, async () => json({}, 503)), /503/);
  assert.equal((await requestQrPromotionPreview("table", cart, new AbortController().signal, context, async () => json({}, 409))).status, "stale");
});

test("late, aborted and invalidated responses cannot be applied to a changed cart or visit", async () => {
  const old = new AbortController();
  let complete;
  const response = requestQrPromotionPreview("table", cart, old.signal, context, () => new Promise(resolve => { complete = resolve; }));
  old.abort();
  complete(json({ success:true, subtotal:2000, discount:1000, expectedTotal:1000, discounts:[] }));
  assert.equal((await response).status, "ok");
  assert.equal(isCurrentQrPromotionResponse(old.signal, "table-1-visit-a-cart-1", { key:"table-1-visit-a-cart-1", allowed:true }), false);
  const current = new AbortController();
  assert.equal(isCurrentQrPromotionResponse(current.signal, "table-1-visit-a-cart-1", { key:"table-1-visit-a-cart-2", allowed:true }), false);
  assert.equal(isCurrentQrPromotionResponse(current.signal, "table-1-visit-a-cart-1", { key:"table-1-visit-b-cart-1", allowed:true }), false);
  assert.equal(isCurrentQrPromotionResponse(current.signal, "table-1-visit-a-cart-1", { key:"table-1-visit-a-cart-1", allowed:false }), false);
  assert.equal(isCurrentQrPromotionResponse(current.signal, "table-1-visit-a-cart-1", { key:"table-1-visit-a-cart-1", allowed:true }), true);
});
