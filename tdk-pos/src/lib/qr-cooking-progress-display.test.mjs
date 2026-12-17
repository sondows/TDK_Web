import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { qrText } from "./qr-copy.ts";

const source = readFileSync(new URL("../app/qrorder/QrOrderHistory.tsx", import.meta.url), "utf8");
const progressComponent = source.slice(source.indexOf("function QrCookingProgressLine"), source.indexOf("function QrReceiptDivider"));

test("QR cooking progress uses a shared five-column grid and merges the side completion area", () => {
  assert.match(progressComponent, /gridTemplateColumns: "17fr 17fr 17fr 29fr 20fr"/);
  assert.match(progressComponent, /kdsKind === "POT"/);
  assert.match(progressComponent, /step: 3, label: qrText\(locale, "kitchenDone"\)/);
  assert.match(progressComponent, /step: 4, label: qrText\(locale, "tableBoil"\)/);
  assert.match(progressComponent, /label: qrText\(locale, "cookDone"\), span: 3/);
  for (const locale of ["ko", "en", "ja", "zh-CN", "zh-TW"]) {
    assert.notEqual(qrText(locale, "kitchenDone"), qrText(locale, "cookDone"), locale);
    assert.notEqual(qrText(locale, "tableBoil"), qrText(locale, "cookDone"), locale);
  }
  assert.match(progressComponent, /span === 3 \? "col-span-3"/);
  assert.match(progressComponent, /current \? "h-\[6px\]" : "h-\[2px\]"/);
  assert.match(progressComponent, /segmentActive \? "h-\[6px\] bg-red-500" : "h-\[2px\] bg-slate-200"/);
  assert.match(progressComponent, /flex h-\[6px\] items-center/);
  assert.match(progressComponent, /grid h-\[6px\] items-center/);
  assert.match(source, /<QrCookingProgressLine kdsKind=\{item\.kdsKind\} progress=\{progress\} \/>/);
});

test("QR boiling progress appears inline without a remaining-time row", () => {
  assert.match(progressComponent, /qrText\(locale, "tableBoil"\).*progress\.timerElapsedSegments \* 10/);
  assert.match(progressComponent, /\{isBoil && current \? currentLabel : label\}/);
  assert.doesNotMatch(progressComponent, /remainingSeconds|남은 시간/);
});
