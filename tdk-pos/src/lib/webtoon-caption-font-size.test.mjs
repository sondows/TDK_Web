import assert from "node:assert/strict";
import test from "node:test";
import { CAPTION_FONT_SIZE_MAX, CAPTION_FONT_SIZE_MIN, normalizeCaptionFontSize, parseCaptionFontSizeInput, stepCaptionFontSize } from "./webtoon-caption-font-size.ts";

test("caption font controls change by one and stop at the existing limits", () => {
  assert.equal(stepCaptionFontSize(8, -1), 7);
  assert.equal(stepCaptionFontSize(8, 1), 9);
  assert.equal(stepCaptionFontSize(CAPTION_FONT_SIZE_MIN, -1), CAPTION_FONT_SIZE_MIN);
  assert.equal(stepCaptionFontSize(CAPTION_FONT_SIZE_MAX, 1), CAPTION_FONT_SIZE_MAX);
  assert.equal(normalizeCaptionFontSize(8.5), 9);
});

test("caption font direct input accepts integers and rejects decimals", () => {
  assert.equal(parseCaptionFontSizeInput("8"), 8);
  assert.equal(parseCaptionFontSizeInput("0"), CAPTION_FONT_SIZE_MIN);
  assert.equal(parseCaptionFontSizeInput("20"), CAPTION_FONT_SIZE_MAX);
  assert.equal(parseCaptionFontSizeInput("8.5"), null);
  assert.equal(parseCaptionFontSizeInput(""), null);
});
