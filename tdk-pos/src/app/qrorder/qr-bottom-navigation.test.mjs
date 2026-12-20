import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const menuClient = readFileSync(new URL("../qr/QrMenuClient.tsx", import.meta.url), "utf8");
const orderHistory = readFileSync(new URL("./QrOrderHistory.tsx", import.meta.url), "utf8");
const navigation = readFileSync(new URL("./QrBottomNavigation.tsx", import.meta.url), "utf8");

test("both table ordering and order history use the common bottom navigation", () => {
  assert.match(orderHistory, /<QrBottomNavigation\b/);
  assert.match(menuClient, /tableOrderMode && <QrBottomNavigation mode="order"/);
});

test("table navigation is inside the collapsible cart and inactive while closed", () => {
  const cartStart = menuClient.indexOf("data-qr-cart-sheet");
  const orderNav = menuClient.indexOf('<QrBottomNavigation mode="order"');
  const cartEnd = menuClient.indexOf("</section>", cartStart);
  assert.ok(cartStart >= 0 && orderNav > cartStart && orderNav < cartEnd);
  assert.match(menuClient, /mode="order" inactive=\{!cartSheetOpen\}/);
  assert.match(menuClient, /cartHeaderVisible = cartSheetOpen \|\| cartHasItems/);
  assert.match(menuClient, /cartPeekHeight = cartHasItems \? 57\.6 : 17\.28/);
  assert.match(navigation, /mode === "history" \? "fixed inset-x-0 bottom-0 z-50" : "relative shrink-0"/);
  assert.match(navigation, /grid w-full max-w-2xl grid-cols-4/);
  assert.match(navigation, /<QrWebtoonIcon \/><span[^>]*>\{qrText\(locale, "webtoons"\)\}/);
  assert.match(menuClient, /returnToCart=\{cartSheetOpen\}/);
  assert.match(navigation, /inert=\{covered \|\| inactive\}/);
  assert.match(menuClient, /paddingBottom: tableOrderMode \? `calc\(\$\{cartPeekHeight\}px \+ env\(safe-area-inset-bottom\)\)`/);
  assert.match(menuClient, /localStorage\.setItem\(cartStorageKey, JSON\.stringify\(cart\)\)/);
  assert.match(menuClient, /router\.push\("\/qrorder", \{ scroll: false \}\)/);
  assert.doesNotMatch(orderHistory, /router\.replace\("\/qrorder\/order"\)/);
  assert.match(orderHistory, /pendingRefresh/);
});
