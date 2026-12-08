import test from "node:test";
import assert from "node:assert/strict";
import { qrCartPotServingCount } from "./qr-menu-cart.ts";

test("방문 인원 기본값은 메뉴명이 아니라 찌개 분류와 수량으로 계산한다", () => {
  const menus = [
    { menuId: 1, kdsKind: "POT", name: "메뉴 A" },
    { menuId: 2, kdsKind: "POT", name: "메뉴 B" },
    { menuId: 3, kdsKind: "ADDON", name: "김치찌개 추가" },
    { menuId: 4, kdsKind: "SOLO", name: "계란말이" },
  ];
  const cart = [{ menuId: 1, qty: 2 }, { menuId: 2, qty: 1 }, { menuId: 3, qty: 4 }, { menuId: 4, qty: 1 }];
  assert.equal(qrCartPotServingCount(cart, menus), 3);
  assert.equal(qrCartPotServingCount(cart.slice(2), menus), 0);
});
