import assert from "node:assert/strict";
import test from "node:test";
import { captionPolygonBounds, moveCaptionPolygon, rectangleCaptionPolygon, translateCaptionPolygon, withCaptionPolygon } from "./webtoon-caption-polygon.ts";
import { fitCaptionText } from "./webtoon-caption-layout.ts";

test("legacy rectangle converts to eight edge points without changing its bounds", () => {
  const box = { x: 10, y: 20, width: 60, height: 30 };
  const points = rectangleCaptionPolygon(box);
  assert.equal(points.length, 8);
  assert.deepEqual(points[1], { x: 40, y: 20 });
  assert.deepEqual(points[3], { x: 70, y: 35 });
  assert.deepEqual(captionPolygonBounds(points), box);
});

test("a point moves independently while concave or crossing movement is constrained", () => {
  const initial = rectangleCaptionPolygon({ x: 10, y: 10, width: 80, height: 80 });
  const changed = moveCaptionPolygon(initial, 1, 0, -9);
  assert.equal(changed[1].y, 1);
  assert.equal(changed[4].y, initial[4].y);
  const invalidTarget = moveCaptionPolygon(changed, 1, 0, 90);
  assert.ok(invalidTarget[1].y < 40);
  assert.ok(captionPolygonBounds(invalidTarget).width > 0);
});

test("moving the whole polygon keeps its shape and clamps it inside the image", () => {
  const initial = rectangleCaptionPolygon({ x: 10, y: 10, width: 80, height: 80 });
  const moved = translateCaptionPolygon(initial, 30, 50);
  assert.deepEqual(captionPolygonBounds(moved), { x: 20, y: 20, width: 80, height: 80 });
  assert.deepEqual(withCaptionPolygon({ ...captionPolygonBounds(moved), fontSize: 4 }, moved).points, moved);
});

test("polygon wrapping uses narrower top and bottom safe spans and keeps every input word", () => {
  const points = [
    { x: 24, y: 0 }, { x: 50, y: 0 }, { x: 76, y: 0 }, { x: 96, y: 50 },
    { x: 76, y: 100 }, { x: 50, y: 100 }, { x: 24, y: 100 }, { x: 4, y: 50 },
  ];
  const text = "A longer English sentence fits inside the speech balloon";
  const result = fitCaptionText({ text, points, width: 200, height: 160, maxFontSize: 24, locale: "en", bold: false, measure: (value, size) => value.length * size * 0.52 });
  assert.ok(result.fits);
  assert.equal(result.lines.map(line => line.text).join(" ").replace(/\s+/gu, " ").trim(), text);
  assert.ok(result.lines.length >= 3);
  assert.ok(result.fontSize <= 24);
  assert.ok(result.lines.every(line => line.width > 0 && line.left >= 0 && line.left + line.width <= 100));
});

test("a Korean caption stays readable in a wide ellipse without a false overflow", () => {
  const points = [
    { x: 20, y: 4 }, { x: 50, y: 0 }, { x: 80, y: 4 }, { x: 100, y: 50 },
    { x: 80, y: 96 }, { x: 50, y: 100 }, { x: 20, y: 96 }, { x: 0, y: 50 },
  ];
  const text = "라면사리 맛있게 먹으려면 이렇게 드셔 보세요!";
  const result = fitCaptionText({ text, points, width: 480, height: 180, maxFontSize: 24, locale: "ko", measure: (value, size) => {
    const korean = value.match(/[가-힣]/gu)?.length ?? 0;
    return (korean + (value.length - korean) * 0.52) * size;
  } });
  assert.ok(result.fits, "a wide ellipse should fit this caption");
  assert.ok(result.fontSize >= 20, `font should stay near the 24px maximum, got ${result.fontSize}: ${JSON.stringify(result.lines)}`);
  assert.equal(result.lines.map(line => line.text).join("").replace(/\s/gu, ""), text.replace(/\s/gu, ""));
});

test("long unspaced Japanese text wraps at grapheme boundaries", () => {
  const points = rectangleCaptionPolygon({ x: 0, y: 0, width: 100, height: 100 });
  const text = "おいしい料理をみんなで楽しみましょう";
  const result = fitCaptionText({ text, points, width: 90, height: 90, maxFontSize: 20, locale: "ja", bold: true, measure: (value, size) => Array.from(value).length * size });
  assert.ok(result.fits);
  assert.equal(result.lines.map(line => line.text).join("").replace(/\s/gu, ""), text);
  assert.ok(result.lines.length > 1);
});

test("all supported caption locales fit the same eight-point ellipse", () => {
  const points = [
    { x: 20, y: 4 }, { x: 50, y: 0 }, { x: 80, y: 4 }, { x: 100, y: 50 },
    { x: 80, y: 96 }, { x: 50, y: 100 }, { x: 20, y: 96 }, { x: 0, y: 50 },
  ];
  const captions = [
    ["ko", "라면사리 맛있게 먹으려면 이렇게 드셔 보세요!"],
    ["en", "Enjoy the ramen noodles while they are warm."],
    ["ja", "ラーメンの麺は温かいうちにお召し上がりください。"],
    ["zh-CN", "请趁热享用拉面。"],
    ["zh-TW", "請趁熱享用拉麵。"],
  ];
  for (const [locale, text] of captions) {
    const result = fitCaptionText({ text, points, width: 480, height: 180, maxFontSize: 24, locale, measure: (value, size) => Array.from(value).reduce((total, character) => total + (/[\u3000-\u9fff\uac00-\ud7af]/u.test(character) ? 1 : 0.52), 0) * size });
    assert.ok(result.fits, `${locale} should fit`);
    assert.ok(result.lines.length > 0, `${locale} should produce visible lines`);
  }
});
