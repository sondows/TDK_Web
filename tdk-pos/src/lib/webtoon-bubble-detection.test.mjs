import assert from "node:assert/strict";
import test from "node:test";
import { detectSpeechBubble } from "./webtoon-bubble-detection.ts";

function image(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([255, 255, 255, 255], i * 4);
  return { width, height, data };
}
function rect(raster, x, y, width, height, color) {
  for (let py = y; py < y + height; py++) for (let px = x; px < x + width; px++) raster.data.set([...color, 255], (py * raster.width + px) * 4);
}
function ellipse(raster, cx, cy, rx, ry) {
  for (let y = cy - ry - 2; y <= cy + ry + 2; y++) for (let x = cx - rx - 2; x <= cx + rx + 2; x++) {
    const distance = Math.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2);
    if (distance > 1) continue;
    raster.data.set(distance > 0.91 ? [20, 20, 20, 255] : [255, 255, 255, 255], (y * raster.width + x) * 4);
  }
}

test("detects one enclosed white bubble and leaves room inside its outline", () => {
  const raster = image(200, 200);
  rect(raster, 45, 50, 110, 80, [255, 255, 255]);
  rect(raster, 42, 47, 116, 3, [20, 20, 20]); rect(raster, 42, 130, 116, 3, [20, 20, 20]);
  rect(raster, 42, 47, 3, 86, [20, 20, 20]); rect(raster, 155, 47, 3, 86, [20, 20, 20]);
  const result = detectSpeechBubble(raster);
  assert.ok(result); assert.ok(result.x > 20 && result.x < 30); assert.ok(result.y > 20 && result.y < 30);
  assert.ok(result.width < 60 && result.height < 45); assert.ok(result.confidence >= 0.55);
  assert.equal(result.points.length, 8);
  assert.ok(result.points[1].x > result.points[0].x && result.points[2].x > result.points[1].x);
});

test("suggests inset eight-point geometry from an elliptical bubble", () => {
  const raster = image(220, 180);
  ellipse(raster, 110, 90, 70, 48);
  const result = detectSpeechBubble(raster);
  assert.ok(result);
  assert.equal(result.points.length, 8);
  assert.ok(result.points[1].x > result.points[0].x && result.points[1].x < result.points[2].x);
  assert.ok(result.points[3].x > result.points[2].x);
  assert.ok(result.points[1].y < result.points[3].y && result.points[5].y > result.points[3].y);
});

test("returns no proposal when speech-bubble detection is ambiguous or the image has no enclosed region", () => {
  const raster = image(160, 120);
  rect(raster, 10, 10, 140, 100, [255, 255, 255]);
  assert.equal(detectSpeechBubble(raster), null);
  assert.equal(detectSpeechBubble({ width: 4, height: 4, data: new Uint8ClampedArray(64) }), null);
});

test("refuses to guess when two similar speech bubbles are present", () => {
  const raster = image(240, 160);
  for (const x of [25, 135]) {
    rect(raster, x + 4, 44, 76, 48, [255, 255, 255]);
    rect(raster, x, 40, 84, 4, [20, 20, 20]); rect(raster, x, 92, 84, 4, [20, 20, 20]);
    rect(raster, x, 40, 4, 56, [20, 20, 20]); rect(raster, x + 80, 40, 4, 56, [20, 20, 20]);
  }
  assert.equal(detectSpeechBubble(raster), null);
});
