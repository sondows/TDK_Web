import assert from "node:assert/strict";
import test from "node:test";
import {
  isWebtoonAssetId,
  canAccessWebtoonImage,
  isWebtoonDisplayColumns,
  isWebtoonSlug,
  moveWebtoonItem,
  parseWebtoonContent,
  parseWebtoonDisplayTranslations,
  parseWebtoonTranslations,
  resolveWebtoonText,
  webtoonSourceHash,
  webtoonTranslationState,
} from "./webtoon-model.ts";

const id = () => crypto.randomUUID();

test("webtoon slugs and asset identifiers are constrained", () => {
  assert.equal(isWebtoonSlug("ramen-story-1"), true);
  assert.equal(isWebtoonSlug("../private"), false);
  assert.equal(isWebtoonSlug("한글"), false);
  assert.equal(isWebtoonAssetId(id()), true);
  assert.equal(isWebtoonAssetId("../secret"), false);
});

test("panels preserve overlay order, styles, and relative coordinates", () => {
  const content = [{ id: id(), assetId: id(), overlays: [{ id: id(), kind: "BUBBLE", textKo: "안녕하세요",
    x: 10, y: 20, width: 60, fontSize: 4, align: "center", color: "#222222", bubbleEnabled: true, bubbleColor: "#ffffffdd" }] }];
  assert.deepEqual(parseWebtoonContent(JSON.stringify(content)), content);
  assert.equal(parseWebtoonContent([{ ...content[0], overlays: [{ ...content[0].overlays[0], x: 45, width: 60 }] }]), null);
  assert.equal(parseWebtoonContent([{ ...content[0], overlays: [{ ...content[0].overlays[0], fontSize: 17 }] }]), null);
  assert.equal(parseWebtoonContent("invalid json"), null);
});

test("translations use source hashes and fall back to Korean for stale or missing values", () => {
  const source = "김치찌개 이야기";
  const current = { text: "Kimchi stew story", sourceHash: webtoonSourceHash(source) };
  const stale = { text: "Old translation", sourceHash: webtoonSourceHash("이전 문장") };
  assert.equal(webtoonTranslationState(source, current.text, current.sourceHash), "CURRENT");
  assert.equal(webtoonTranslationState(source, stale.text, stale.sourceHash), "STALE");
  assert.equal(webtoonTranslationState(source, "", null), "UNTRANSLATED");
  assert.equal(resolveWebtoonText(source, current), current.text);
  assert.equal(resolveWebtoonText(source, stale), source);
  assert.equal(resolveWebtoonText(source, undefined), source);
  assert.deepEqual(parseWebtoonTranslations({ title: { en: current }, overlays: { [id()]: { ja: stale } } }).title.en, current);
  assert.equal(parseWebtoonDisplayTranslations({ ko: current }), null);
});

test("display layout is limited to one or two columns and drag order is reversible", () => {
  assert.equal(isWebtoonDisplayColumns(1), true);
  assert.equal(isWebtoonDisplayColumns(2), true);
  assert.equal(isWebtoonDisplayColumns(3), false);
  assert.deepEqual(moveWebtoonItem(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveWebtoonItem(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
  assert.deepEqual(moveWebtoonItem(["a"], 2, 0), ["a"]);
});

test("image access follows current audience flags or administrator access", () => {
  assert.equal(canAccessWebtoonImage({ publicEnabled: true, qrEnabled: false, hasQrSession: false, isAdmin: false }), true);
  assert.equal(canAccessWebtoonImage({ publicEnabled: false, qrEnabled: true, hasQrSession: true, isAdmin: false }), true);
  assert.equal(canAccessWebtoonImage({ publicEnabled: false, qrEnabled: true, hasQrSession: false, isAdmin: false }), false);
  assert.equal(canAccessWebtoonImage({ publicEnabled: false, qrEnabled: false, hasQrSession: true, isAdmin: false }), false);
  assert.equal(canAccessWebtoonImage({ publicEnabled: false, qrEnabled: false, hasQrSession: false, isAdmin: true }), true);
});

test("scene captions and translated captions retain stable scene ids alongside existing overlays", () => {
  const panelId = id(), assetId = id(), overlayId = id();
  const panels = [{ id: panelId, assetId, captionKo: "첫 줄\n두 번째 줄", overlays: [{ id: overlayId, kind: "BUBBLE", textKo: "말풍선", x: 10, y: 20, width: 50, fontSize: 3, align: "center", color: "#000000", bubbleEnabled: true, bubbleColor: "#ffffff" }] }];
  assert.deepEqual(parseWebtoonContent(panels), panels);
  const text = { text: "First scene", sourceHash: webtoonSourceHash(panels[0].captionKo) };
  const parsed = parseWebtoonTranslations({ captions: { [panelId]: { en: text } }, overlays: { [overlayId]: { ja: text } } });
  assert.deepEqual(parsed.captions[panelId].en, text);
  assert.deepEqual(parsed.overlays[overlayId].ja, text);
  assert.equal(resolveWebtoonText(panels[0].captionKo, parsed.captions[panelId].en), text.text);
});

test("caption geometry is validated without changing legacy overlays", () => {
  const panel = { id: id(), assetId: id(), captionKo: "문장", overlays: [], captionBox: { x: 10, y: 20, width: 50, height: 30, fontSize: 4, bold: true, color: "#123456" } };
  assert.deepEqual(parseWebtoonContent([panel]), [panel]);
  assert.equal(parseWebtoonContent([{ ...panel, captionBox: { ...panel.captionBox, y: 90, height: 20 } }]), null);
  assert.equal(parseWebtoonContent([{ ...panel, captionBox: { ...panel.captionBox, color: "red" } }]), null);
  assert.deepEqual(parseWebtoonContent([{ id: panel.id, assetId: panel.assetId, overlays: [] }]), [{ id: panel.id, assetId: panel.assetId, overlays: [] }]);
});

test("legacy four-boundary caption values remain unchanged and valid polygon values round-trip in scene JSON", () => {
  const idValue = id(), assetId = id();
  const legacy = { x: 10, y: 20, width: 50, height: 30, fontSize: 4, bold: false, color: "#000000" };
  const panel = { id: idValue, assetId, overlays: [], captionBox: legacy };
  assert.deepEqual(parseWebtoonContent([panel])[0].captionBox, legacy);
  const points = [{ x: 20, y: 10 }, { x: 50, y: 5 }, { x: 80, y: 10 }, { x: 90, y: 50 }, { x: 80, y: 90 }, { x: 50, y: 95 }, { x: 20, y: 90 }, { x: 10, y: 50 }];
  const polygon = { ...legacy, x: 10, y: 5, width: 80, height: 90, points };
  assert.deepEqual(parseWebtoonContent([{ ...panel, captionBox: polygon }])[0].captionBox, polygon);
  const crossed = points.map(point => ({ ...point })); [crossed[2], crossed[6]] = [crossed[6], crossed[2]];
  assert.equal(parseWebtoonContent([{ ...panel, captionBox: { ...polygon, points: crossed } }]), null);
});
