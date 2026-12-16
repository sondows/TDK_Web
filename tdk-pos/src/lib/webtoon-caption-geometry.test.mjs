import assert from "node:assert/strict";
import test from "node:test";
import { moveCaptionBox } from "./webtoon-caption-geometry.ts";
const base = { x: 10, y: 20, width: 50, height: 30, fontSize: 4, bold: false, color: "#000000" };
test("caption moves within the image without changing style or size", () => {
  assert.deepEqual(moveCaptionBox(base, "move", -100, 100), { ...base, x: 0, y: 70 });
});
test("all four corners resize inside the image and preserve the opposite corner", () => {
  for (const corner of ["nw", "ne", "sw", "se"]) {
    const result = moveCaptionBox(base, corner, corner.includes("w") ? -100 : 100, corner.includes("n") ? -100 : 100);
    assert.ok(result.x >= 0 && result.y >= 0 && result.x + result.width <= 100 && result.y + result.height <= 100);
    assert.equal(corner.includes("w") ? result.x + result.width : result.x, corner.includes("w") ? 60 : 10);
    assert.equal(corner.includes("n") ? result.y + result.height : result.y, corner.includes("n") ? 50 : 20);
    assert.equal(result.color, base.color);
  }
});
