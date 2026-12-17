import test from "node:test";
import assert from "node:assert/strict";
import { toQrContentPreviewItems } from "./qr-content-preview-model.ts";
import { QR_COPY } from "./qr-copy.ts";

const record = (id, type, overrides = {}) => ({
  id, screen: "order_history", position: "bottom", type, translations: null, webtoonId: null,
  isActive: true, sortOrder: Number(id), revision: 1, createdAt: new Date(0), updatedAt: new Date(0), ...overrides,
});

test("admin QR preview follows content order, visibility switches, and QR webtoon eligibility", () => {
  const items = [
    record("1", "text", { translations: { ko: "위 안내", en: "Top notice" } }),
    record("2", "webtoon", { webtoonId: "qr-on" }),
    record("3", "text", { isActive: false, translations: { ko: "숨김 안내" } }),
    record("4", "webtoon", { webtoonId: "qr-off" }),
    record("5", "webtoon", { webtoonId: "no-thumbnail" }),
    record("6", "webtoon", { webtoonId: "no-content" }),
  ];
  const webtoons = [
    { id: "qr-on", titleKo: "QR 표시 웹툰", thumbnailUrl: "/thumb/on", qrEnabled: true, customerEligible: true },
    { id: "qr-off", titleKo: "QR 숨김 웹툰", thumbnailUrl: "/thumb/off", qrEnabled: false, customerEligible: true },
    { id: "no-thumbnail", titleKo: "이미지 없는 웹툰", thumbnailUrl: null, qrEnabled: true, customerEligible: true },
    { id: "no-content", titleKo: "본문 없는 웹툰", thumbnailUrl: "/thumb/empty", qrEnabled: true, customerEligible: false },
  ];

  assert.deepEqual(toQrContentPreviewItems(items, webtoons), [
    { id: "1", type: "text", text: "위 안내" },
    { id: "2", type: "webtoon", webtoonId: "qr-on", title: "QR 표시 웹툰", thumbnailUrl: "/thumb/on" },
  ]);
  assert.deepEqual(toQrContentPreviewItems([], webtoons), []);
});

test("AI helper wording is unified across all supported QR locales", () => {
  assert.deepEqual(QR_COPY.aiAssistant, ["AI 도우미", "AI Assistant", "AIアシスタント", "AI助手", "AI 助理"]);
  assert.deepEqual(QR_COPY.aiPreparing, ["AI 도우미 준비 중입니다.", "The AI assistant is coming soon.", "AIアシスタントは準備中です。", "AI助手正在准备中。", "AI 助理準備中。"]);
});
