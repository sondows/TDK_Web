import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const sectionSource = readFileSync(new URL("../app/qrorder/QrWebtoonSection.tsx", import.meta.url), "utf8");
const cardSource = readFileSync(new URL("../app/qrorder/QrWebtoonCard.tsx", import.meta.url), "utf8");
const homeContentSource = readFileSync(new URL("../app/qrorder/QrHomeContent.tsx", import.meta.url), "utf8");
const bottomNavigationSource = readFileSync(new URL("../app/qrorder/QrBottomNavigation.tsx", import.meta.url), "utf8");
const webtoonMenuSource = readFileSync(new URL("../app/qrorder/QrWebtoonBottomMenu.tsx", import.meta.url), "utf8");
const readerSource = readFileSync(new URL("../app/webtoon/WebtoonReader.tsx", import.meta.url), "utf8");
const publicListSource = readFileSync(new URL("../app/webtoon/WebtoonPublicList.tsx", import.meta.url), "utf8");
const brandSource = readFileSync(new URL("../app/webtoon/WebtoonBrandHeader.tsx", import.meta.url), "utf8");

test("webtoon list uses the localized TDK webtoon title and shared book icon", () => {
  assert.match(sectionSource, /qrText\(locale, "webtoons"\)/);
  assert.match(sectionSource, /settings\.titleKo === "웹툰 이야기"/);
  assert.match(sectionSource, /settings\.titleKo === "매장웹툰"/);
  assert.match(sectionSource, /<WebtoonBrandHeader \/>/);
  assert.match(brandSource, /sticky top-0/);
  assert.match(brandSource, /탑동김치찌개/);
  const bookIconPath = /<path d="(M12 6c-2-2[^"]+)"[^>]*\/>/;
  assert.equal(brandSource.match(bookIconPath)?.[1], bottomNavigationSource.match(bookIconPath)?.[1]);
});

test("webtoon cards retain the title banner and image layout, with single-column 24px spacing", () => {
  assert.match(sectionSource, /grid grid-cols-1 gap-y-6/);
  assert.match(cardSource, /mb-2 grid min-h-9 grid-cols-\[24px_minmax\(0,1fr\)_24px\]/);
  assert.match(cardSource, /bg-\[#DFE8F2\]/);
  assert.match(cardSource, /min-w-0 break-words text-center font-bold/);
  assert.match(cardSource, /aspect-\[16\/10\]/);
  assert.match(cardSource, /className="object-contain"/);
  assert.match(cardSource, /onClick=\{\(\) => onOpen\(card\)\}/);
  assert.doesNotMatch(cardSource, /border-|shadow-/);
});

test("home-bottom linked webtoons reuse the same card without a separate list title", () => {
  assert.match(homeContentSource, /<QrWebtoonCard/);
  assert.doesNotMatch(homeContentSource, /웹툰 이야기|매장웹툰|TDK 웹툰/);
});

test("public list localizes the TDK webtoon brand while preserving customized titles", () => {
  assert.match(publicListSource, /<WebtoonBrandHeader \/>/);
  assert.match(publicListSource, /titleKo === "웹툰 이야기"/);
  assert.match(publicListSource, /data && !isDefaultTitle \? <h1/);
  assert.match(publicListSource, /qrText\(locale, "noWebtoons"\)/);
});

test("QR webtoon list and reader escape the home stacking layer and share four navigation actions", () => {
  assert.match(sectionSource, /createPortal\(<div className="fixed inset-0 z-\[80\]/);
  assert.match(sectionSource, /createPortal\(<WebtoonReader/);
  assert.match(sectionSource, /router\.push\("\/qrorder\/order"\)/);
  assert.match(webtoonMenuSource, /grid-cols-4/);
  const actionOrder = ["QrHomeIcon", "QrWebtoonIcon", "QrLanguageIcon", "QrOrderIcon"].map(icon => webtoonMenuSource.indexOf(`<${icon} />`));
  assert.ok(actionOrder.every((position, index) => position >= 0 && (index === 0 || actionOrder[index - 1] < position)));
  assert.match(readerSource, /<QrWebtoonBottomMenu mode="reader"/);
  assert.match(readerSource, /<WebtoonBrandHeader \/>/);
  assert.doesNotMatch(readerSource, /storeName\?\.trim\(\)/);
  assert.match(readerSource, /publicMode \? <div/);
});
