import test from "node:test";
import assert from "node:assert/strict";
import { shouldShowQrCustomerAiAssistant, shouldShowQrHomeAiAssistant } from "./qr-home-ai-visibility.ts";

test("QR home assistant requires the screen preference and safe runtime availability", () => {
  assert.equal(shouldShowQrHomeAiAssistant(true, true), true);
  assert.equal(shouldShowQrHomeAiAssistant(false, true), false);
  assert.equal(shouldShowQrHomeAiAssistant(true, false), false);
});

test("QR order assistant requires display, customer, QR-type and runtime gates", () => {
  assert.equal(shouldShowQrCustomerAiAssistant(true, true, true, true), true);
  assert.equal(shouldShowQrCustomerAiAssistant(false, true, true, true), false);
  assert.equal(shouldShowQrCustomerAiAssistant(true, false, true, true), false);
  assert.equal(shouldShowQrCustomerAiAssistant(true, true, false, true), false);
  assert.equal(shouldShowQrCustomerAiAssistant(true, true, true, false), false);
});
