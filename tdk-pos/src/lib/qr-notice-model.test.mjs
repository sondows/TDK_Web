import test from "node:test";
import assert from "node:assert/strict";
import { displayableQrNotices, linkedQrNotice, normalizeQrNoticeTranslations, parseQrNoticeTranslations, publicQrNotice, serializeQrNoticeTranslations } from "./qr-notice-model.ts";

const textBlock = (overrides = {}) => ({ id: "c3a60c19-cf70-4e94-a22b-39fdb565ad54", type: "text", text: "첫 줄\n둘째 줄", style: "paragraph", bold: false, highlight: false, ...overrides });

test("only notices with a visible title and text or an image occupy the title area", () => {
  const notices = [
    { id:"empty-title", title:" \n ", blocks:[textBlock()] },
    { id:"empty-body", title:"제목", blocks:[] },
    { id:"blank-body", title:"제목", blocks:[textBlock({ text:" \n " })] },
    { id:"one-line", title:"한 줄 안내", blocks:[textBlock({ text:"내용" })] },
    { id:"multi-line", title:"첫 줄\n둘째 줄", blocks:[textBlock()] },
    { id:"image", title:"이미지 안내", blocks:[{ id:"image", type:"image", imageUrl:"/api/qr/notices/images/test" }] },
  ];
  assert.deepEqual(displayableQrNotices([]), []);
  assert.deepEqual(displayableQrNotices(notices).map(notice => notice.id), ["one-line", "multi-line", "image"]);
  assert.equal(displayableQrNotices(notices)[1].title, "첫 줄\n둘째 줄");
});

test("notice title and structured text/image blocks round trip", () => {
  const value = normalizeQrNoticeTranslations({ ko: { title: "주차 안내", blocks: [textBlock(), { id: "a072ef26-98a7-4c41-b7c5-28c4dc640d1a", type: "image", assetId: "d3519cb2-c301-451e-b3aa-888682bbb641" }] } });
  assert.ok(value);
  assert.deepEqual(parseQrNoticeTranslations(serializeQrNoticeTranslations(value)), value);
});

test("linked notice retains optional size and alignment through storage and translation", () => {
  const block = textBlock({ fontSize: "large", align: "center", text: "source" });
  const value = normalizeQrNoticeTranslations({ ko: { title: "title", blocks: [block], manualTranslations: { en: { [block.id]: { source: "source", text: "translated" } } } } });
  const result = linkedQrNotice(1, parseQrNoticeTranslations(serializeQrNoticeTranslations(value)), "en");
  assert.equal(result.blocks[0].text, "translated");
  assert.equal(result.blocks[0].fontSize, "large");
  assert.equal(result.blocks[0].align, "center");
  assert.equal(normalizeQrNoticeTranslations({ ko: { title: "title", blocks: [{ ...block, align: "invalid" }] } }), null);
});

test("rejects empty titles and malformed or unsupported blocks", () => {
  assert.equal(normalizeQrNoticeTranslations({ ko: { title: "  ", blocks: [] } }), null);
  assert.equal(normalizeQrNoticeTranslations({ ko: { title: "제목", blocks: [{ ...textBlock(), style: "script" }] } }), null);
  assert.equal(normalizeQrNoticeTranslations({ ko: { title: "제목", blocks: [{ id: "bad", type: "image", assetId: "../../secret" }] } }), null);
});

test("keeps markup-like text as inert plain text in the public projection", () => {
  const translations = normalizeQrNoticeTranslations({ ko: { title: "안내", blocks: [textBlock({ text: "<script>alert(1)</script>" })] } });
  assert.equal(publicQrNotice(12, translations, "ko")?.blocks[0].text, "<script>alert(1)</script>");
});

test("uses Korean as the fallback and exposes image URLs without storage paths", () => {
  const translations = normalizeQrNoticeTranslations({ ko: { title: "한국어 안내", blocks: [{ id: "a072ef26-98a7-4c41-b7c5-28c4dc640d1a", type: "image", assetId: "d3519cb2-c301-451e-b3aa-888682bbb641" }] } });
  const publicNotice = publicQrNotice(9, translations, "en");
  assert.equal(publicNotice?.title, "한국어 안내");
  assert.deepEqual(publicNotice?.blocks[0], { id: "a072ef26-98a7-4c41-b7c5-28c4dc640d1a", type: "image", imageUrl: "/api/qr/notices/images/d3519cb2-c301-451e-b3aa-888682bbb641" });
});

test("manual translations preserve block identities and independent Chinese languages without changing public output", () => {
  const first = textBlock();
  const second = textBlock({ id: "1c5616ca-ff05-4b4c-870c-933a4a695e61", text: "다른 문단" });
  const manualTranslations = { "zh-CN": { [first.id]: { text: "简体", source: first.text } }, "zh-TW": { [first.id]: { text: "繁體", source: first.text } } };
  const value = normalizeQrNoticeTranslations({ ko: { title: "제목", blocks: [first, second], manualTranslations }, zh: { title: "旧", blocks: [first] } });
  assert.deepEqual(parseQrNoticeTranslations(serializeQrNoticeTranslations(value)), value);
  const reordered = normalizeQrNoticeTranslations({ ...value, ko: { ...value.ko, blocks: [second, first] } });
  assert.deepEqual(reordered.ko.manualTranslations, manualTranslations);
  assert.equal(reordered.zh.title, "旧");
  assert.equal(publicQrNotice(1, reordered, "zh-CN").title, "제목");
});

test("invalid manual entry identifiers and oversized text are rejected", () => {
  const ko = { title: "제목", blocks: [textBlock()] };
  assert.equal(normalizeQrNoticeTranslations({ ko: { ...ko, manualTranslations: { en: { bad: { text: "x", source: "x" } } } } }), null);
  assert.equal(normalizeQrNoticeTranslations({ ko: { ...ko, manualTranslations: { en: { title: { text: "x".repeat(101), source: "x" } } } } }), null);
});

test("linked notices use matching source translations per block and retain Korean images and styles", () => {
  const first = textBlock({ text: "안내", bold: true });
  const second = textBlock({ id: "1c5616ca-ff05-4b4c-870c-933a4a695e61", text: "변경 원문" });
  const image = { id: "a072ef26-98a7-4c41-b7c5-28c4dc640d1a", type: "image", assetId: "d3519cb2-c301-451e-b3aa-888682bbb641" };
  const translations = normalizeQrNoticeTranslations({ ko: { title: "제목", blocks: [first, image, second], manualTranslations: { en: { title: { text: "Title", source: "제목" }, [first.id]: { text: "Notice", source: "안내" }, [second.id]: { text: "Old", source: "이전 원문" } }, "zh-CN": { [first.id]: { text: "简", source: "안내" } }, "zh-TW": { [first.id]: { text: "繁", source: "안내" } } } } });
  const english = linkedQrNotice(1, translations, "en");
  assert.equal(english.title, "Title");
  assert.equal(english.blocks[0].text, "Notice");
  assert.equal(english.blocks[0].bold, true);
  assert.equal(english.blocks[1].type, "image");
  assert.equal(english.blocks[2].text, "변경 원문");
  assert.equal(linkedQrNotice(1, translations, "ja").blocks[0].text, "안내");
  assert.equal(linkedQrNotice(1, translations, "zh-CN").blocks[0].text, "简");
  assert.equal(linkedQrNotice(1, translations, "zh-TW").blocks[0].text, "繁");
});
