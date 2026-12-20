import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeQrOriginDocument, encodeQrOriginDocument, parseQrOriginImport, parseQrOriginMarkdown, parseQrOriginPastedText, parseQrMenuDescriptionInput, qrMenuDescriptionStatus, qrOriginHasDisplayText, qrOriginTextRuns, splitQrOriginTranslationDocument,
} from "./qr-menu-description-model.ts";

test("description input preserves multiline origin text exactly", () => {
  const originDescription = "돼지고기: 국내산(제주산)\n\n김치: 배추 국내산, 고춧가루 국내산\n두부: 대두 국내산";
  assert.deepEqual(parseQrMenuDescriptionInput({
    shortDescription: " 짧은 설명 ", detailDescription: " 상세 설명 ", originDescription,
  }), {
    shortDescription: " 짧은 설명 ", detailDescription: "상세 설명", originDescription,
  });
});

test("each description section can be saved independently, including empty origin text", () => {
  assert.ok(parseQrMenuDescriptionInput({ shortDescription: "간단설명만", detailDescription: "", originDescription: "" }));
  assert.ok(parseQrMenuDescriptionInput({ shortDescription: "", detailDescription: "상세설명만", originDescription: "" }));
  assert.ok(parseQrMenuDescriptionInput({ shortDescription: "", detailDescription: "", originDescription: "원산지만" }));
  assert.ok(parseQrMenuDescriptionInput({ shortDescription: "", detailDescription: "", originDescription: "" }));
});

test("rejects values beyond configured limits and malformed payloads", () => {
  assert.equal(parseQrMenuDescriptionInput({ shortDescription: "x".repeat(1001), detailDescription: "", originDescription: "" }), null);
  assert.equal(parseQrMenuDescriptionInput({ shortDescription: "", detailDescription: "x".repeat(10001), originDescription: "" }), null);
  assert.equal(parseQrMenuDescriptionInput({ shortDescription: "", detailDescription: "", originDescription: "x".repeat(10001) }), null);
  assert.equal(parseQrMenuDescriptionInput({ shortDescription: "", detailDescription: "" }), null);
});

test("management status counts freeform origin text as one independent section", () => {
  assert.equal(qrMenuDescriptionStatus({ shortDescription: "", detailDescription: "", originDescription: "" }), "미작성");
  assert.equal(qrMenuDescriptionStatus({ shortDescription: "짧은 설명", detailDescription: "", originDescription: "" }), "일부 작성");
  assert.equal(qrMenuDescriptionStatus({ shortDescription: "짧은 설명", detailDescription: "상세 설명", originDescription: "돼지고기: 국내산" }), "작성 완료");
});

test("rich origin descriptions roundtrip bold ranges without changing text or blank lines", () => {
  const document = { text: "찌개김치:\n\n배추(국내산)\n일반 글씨", boldRanges: [[0, 5], [15, 17]] };
  const stored = encodeQrOriginDocument(document);
  assert.deepEqual(decodeQrOriginDocument(stored), document);
  assert.deepEqual(qrOriginTextRuns(stored), [
    { text: "찌개김치:", bold: true }, { text: "\n\n배추(국내산)\n", bold: false }, { text: "일반", bold: true }, { text: " 글씨", bold: false },
  ]);
});

test("pasted Markdown bold is converted while line breaks and unmatched markers remain", () => {
  assert.deepEqual(parseQrOriginMarkdown("**돼지**: 국내산\n김치 **국내산**\n미완성 **"),{text:"돼지: 국내산\n김치 국내산\n미완성 **",boldRanges:[[0,2],[11,14]]});
});

test("pasted Markdown and paired literal strong/b tags share one safe text and range format", () => {
  assert.deepEqual(parseQrOriginPastedText("**Black Pork Shoulder** (Jeju)\n<strong>Stew Kimchi</strong> : Napa cabbage\n<b class=\"copied\">Stew Seasoning Paste</b> : Garlic\n<strong>Broth"), {
    text: "Black Pork Shoulder (Jeju)\nStew Kimchi : Napa cabbage\nStew Seasoning Paste : Garlic\n<strong>Broth",
    boldRanges: [[0, 19], [27, 38], [54, 74]],
  });
  assert.deepEqual(parseQrOriginPastedText("<strong>Nested <b>bold</b></strong> and <b>unclosed"), {
    text: "Nested bold and <b>unclosed", boldRanges: [[0, 11]],
  });
});

test("origin bulk import converts Markdown with the existing rich format and keeps plain or encoded values stable", () => {
  const input = "**Frankfurter Sausage** : Pork (South Korea)\n**Vienna Sausage** : Pork (South Korea)\n\nPlain: text";
  const imported = parseQrOriginImport(input);
  assert.deepEqual(decodeQrOriginDocument(imported), {
    text: "Frankfurter Sausage : Pork (South Korea)\nVienna Sausage : Pork (South Korea)\n\nPlain: text",
    boldRanges: [[0, 19], [41, 55]],
  });
  assert.equal(parseQrOriginImport("ordinary origin text\nsecond line"), "ordinary origin text\nsecond line");
  assert.equal(parseQrOriginImport(imported), imported);
  assert.deepEqual(decodeQrOriginDocument(parseQrOriginImport("**A** and **B**\n**C**")), {
    text: "A and B\nC", boldRanges: [[0, 1], [6, 7], [8, 9]],
  });
  assert.equal(decodeQrOriginDocument(parseQrOriginImport("unmatched **marker")).text, "unmatched **marker");
});

test("rich four-language origin import keeps each language, line breaks and bold ranges separate", () => {
  const document = parseQrOriginPastedText("**Black Pork Shoulder**: Korea\nRice: Korea\n\n**黒豚肩肉**: 韓国\n米: 韓国\n\n**黑猪前腿肉**：韩国\n大米：韩国\n\n**黑豬前腿肉**：韓國\n白米：韓國");
  const blocks = splitQrOriginTranslationDocument(document);
  assert.ok(blocks);
  assert.deepEqual(blocks.map(block => decodeQrOriginDocument(encodeQrOriginDocument(block))), [
    { text: "Black Pork Shoulder: Korea\nRice: Korea", boldRanges: [[0, 19]] },
    { text: "黒豚肩肉: 韓国\n米: 韓国", boldRanges: [[0, 4]] },
    { text: "黑猪前腿肉：韩国\n大米：韩国", boldRanges: [[0, 5]] },
    { text: "黑豬前腿肉：韓國\n白米：韓國", boldRanges: [[0, 5]] },
  ]);
  assert.equal(splitQrOriginTranslationDocument(parseQrOriginPastedText("**English**\n\n日本語\n\n简体中文")), null);
});

test("legacy plain origin values remain plain and hostile markup stays text", () => {
  const legacy = "찌개김치:\n<strong>국내산</strong><script>alert(1)</script>";
  assert.deepEqual(decodeQrOriginDocument(legacy), { text: legacy, boldRanges: [] });
  assert.deepEqual(qrOriginTextRuns(legacy), [{ text: legacy, bold: false }]);
});

test("origin display visibility depends on rendered text rather than stored markup", () => {
  assert.equal(qrOriginHasDisplayText(null), false);
  assert.equal(qrOriginHasDisplayText(undefined), false);
  assert.equal(qrOriginHasDisplayText(" \n\t "), false);
  assert.equal(qrOriginHasDisplayText("<p><br></p><div></div>"), false);
  assert.equal(qrOriginHasDisplayText("<p>&nbsp;</p>"), false);
  assert.equal(qrOriginHasDisplayText("<p>돼지고기: 국내산</p>"), true);
  assert.equal(qrOriginHasDisplayText(encodeQrOriginDocument({ text: " \n ", boldRanges: [] })), false);
  assert.equal(qrOriginHasDisplayText(encodeQrOriginDocument({ text: "돼지고기 국내산", boldRanges: [[0, 4]] })), true);
});

test("structured origin input is limited by its text content, not JSON formatting overhead", () => {
  const richValue = encodeQrOriginDocument({ text: "가".repeat(10000), boldRanges: [[0, 1]] });
  assert.equal(parseQrMenuDescriptionInput({ shortDescription: "", detailDescription: "", originDescription: richValue })?.originDescription, richValue);
  assert.equal(parseQrMenuDescriptionInput({ shortDescription: "", detailDescription: "", originDescription: encodeQrOriginDocument({ text: "가".repeat(10001), boldRanges: [] }) }), null);
});
