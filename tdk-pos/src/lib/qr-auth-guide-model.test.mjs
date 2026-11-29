import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_QR_AUTH_GUIDE, DEFAULT_TV_QR_AUTH_CODE_DISPLAY, normalizeQrAuthGuideText, parseQrAuthCodeValiditySeconds,
  parseQrTvAuthCodeColor, parseQrTvAuthCodeOutlineWidth, resolveTvQrAuthCodeDisplaySettings,
  QR_AUTH_CODE_VALIDITY_DEFAULT_SECONDS, QR_AUTH_CODE_VALIDITY_MAX_SECONDS, QR_TV_AUTH_CODE_OUTLINE_WIDTH_MAX,
  qrAuthGuideAssetId, qrAuthGuideImageUrl } from "./qr-auth-guide-model.ts";

test("QR authentication guide has useful defaults and needs no photo", () => {
  assert.deepEqual(DEFAULT_QR_AUTH_GUIDE, {
    title: "QR 인증하기",
    message: "매장 TV에 표시된 숫자 2자리를 입력해 주세요.",
    imageUrl: null,
  });
});

test("QR guide text fits the existing settings rows and rejects blank or oversized values", () => {
  assert.deepEqual(normalizeQrAuthGuideText(" QR 인증하기 ", " 안내 문구 "), { title: "QR 인증하기", message: "안내 문구" });
  assert.ok(normalizeQrAuthGuideText("가".repeat(80), "나".repeat(200)));
  for (const [title, message] of [[" ", "안내"], ["제목", ""], ["가".repeat(81), "안내"], ["제목", "나".repeat(201)], [1, "안내"]]) {
    assert.equal(normalizeQrAuthGuideText(title, message), null);
  }
});

test("authentication guide images use an isolated UUID path", () => {
  const id = "d3519cb2-c301-451e-b3aa-888682bbb641";
  assert.ok(qrAuthGuideAssetId.test(id));
  assert.ok(!qrAuthGuideAssetId.test("../menu.webp"));
  assert.equal(qrAuthGuideImageUrl(id), `/api/qr/order-auth/guide-image/${id}`);
});

test("TV authentication validity accepts integer seconds within the server limit", () => {
  assert.equal(QR_AUTH_CODE_VALIDITY_DEFAULT_SECONDS, 30);
  for (const seconds of [1, 30, QR_AUTH_CODE_VALIDITY_MAX_SECONDS]) {
    assert.equal(parseQrAuthCodeValiditySeconds(String(seconds)), seconds);
  }
  for (const value of [null, "", "0", "-1", "1.5", "1e2", "abc", " 30 ", "9999999999999999999999",
    String(QR_AUTH_CODE_VALIDITY_MAX_SECONDS + 1)]) assert.equal(parseQrAuthCodeValiditySeconds(value), null);
});

test("TV QR auth code style validates six digit HEX colors and normalizes the case", () => {
  assert.equal(parseQrTvAuthCodeColor("#ff33aA"), "#FF33AA");
  for (const value of [null, "", "FFFFFF", "#FFF", "#FFFFFF00", "#GG0000", " #FFFFFF", "#FFFFFF ", 123]) {
    assert.equal(parseQrTvAuthCodeColor(value), null);
  }
});

test("TV QR auth code outline width is an integer from zero through sixteen", () => {
  assert.equal(parseQrTvAuthCodeOutlineWidth("0"), 0);
  assert.equal(parseQrTvAuthCodeOutlineWidth("6"), 6);
  assert.equal(parseQrTvAuthCodeOutlineWidth(String(QR_TV_AUTH_CODE_OUTLINE_WIDTH_MAX)), 16);
  for (const value of [null, "", "-1", "1.5", "1e1", "17", " 6", "06", 6]) {
    assert.equal(parseQrTvAuthCodeOutlineWidth(value), null);
  }
});

test("missing or malformed stored TV QR display settings fall back to the existing display defaults", () => {
  assert.deepEqual(DEFAULT_TV_QR_AUTH_CODE_DISPLAY, { textColor: "#FFFFFF", outlineColor: "#000000", outlineWidth: 6 });
  assert.deepEqual(resolveTvQrAuthCodeDisplaySettings(null, "invalid", "17"), DEFAULT_TV_QR_AUTH_CODE_DISPLAY);
  assert.deepEqual(resolveTvQrAuthCodeDisplaySettings("#00ff66", "#0088ff", "0"), {
    textColor: "#00FF66", outlineColor: "#0088FF", outlineWidth: 0,
  });
});
