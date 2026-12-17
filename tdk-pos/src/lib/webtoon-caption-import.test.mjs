import assert from "node:assert/strict";
import test from "node:test";
import { CAPTION_LANGUAGE_LABELS, parseForeignCaptions, parseKoreanCaptions } from "./webtoon-caption-import.ts";

test("caption language labels localize codes without changing their keys", () => {
  assert.deepEqual(Object.entries(CAPTION_LANGUAGE_LABELS), [
    ["en", "영어"], ["ja", "일본어"], ["zh-CN", "중국어 간체"], ["zh-TW", "중국어 번체"],
  ]);
});

test("Korean bulk import maps the first paragraph to the title and the rest to scenes", () => {
  const result = parseKoreanCaptions("라면사리 맛있게 먹으려면~\r\n\r\n김치찌개와 라면사리, 환상의 조합!\r\n\r\n라면사리는 찌개를 조금 드신 후에 넣어주세요!", 2);
  assert.deepEqual(result, { ok: true, groups: ["라면사리 맛있게 먹으려면~", "김치찌개와 라면사리, 환상의 조합!", "라면사리는 찌개를 조금 드신 후에 넣어주세요!"] });
});

test("Korean bulk import requires exactly one title plus one paragraph per scene", () => {
  assert.equal(parseKoreanCaptions("Title only", 0).ok, true);
  assert.equal(parseKoreanCaptions("Title\n\nScene 1", 1).ok, true);
  assert.match(parseKoreanCaptions("Scene 1\n\nScene 2", 2).message, /타이틀 1개/);
  assert.equal(parseKoreanCaptions("Title\n\nScene 1\n\nExtra", 1).ok, false);
});

test("foreign bulk import uses four ordered lines for title and each scene", () => {
  const result = parseForeignCaptions("EN title\nJA title\nCN title\nTW title\n\nEN scene 1\nJA scene 1\nCN scene 1\nTW scene 1\n\nEN scene 2\nJA scene 2\nCN scene 2\nTW scene 2", 2);
  assert.deepEqual(result, { ok: true, groups: [
    { en: "EN title", ja: "JA title", "zh-CN": "CN title", "zh-TW": "TW title" },
    { en: "EN scene 1", ja: "JA scene 1", "zh-CN": "CN scene 1", "zh-TW": "TW scene 1" },
    { en: "EN scene 2", ja: "JA scene 2", "zh-CN": "CN scene 2", "zh-TW": "TW scene 2" },
  ] });
});

test("foreign bulk import rejects missing paragraphs or malformed four-language groups", () => {
  assert.equal(parseForeignCaptions("EN title\nJA title\nCN title\nTW title", 1).ok, false);
  assert.match(parseForeignCaptions("EN title\nJA title\nCN title\nTW title\n\nEN scene\nJA scene\nCN scene", 1).message, /1번째 장면/);
  assert.match(parseForeignCaptions("EN title\nJA title\nCN title", 0).message, /타이틀/);
});
