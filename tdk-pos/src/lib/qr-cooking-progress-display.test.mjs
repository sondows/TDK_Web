import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../app/qrorder/QrOrderHistory.tsx", import.meta.url), "utf8");
const progressComponent = source.slice(source.indexOf("function QrCookingProgressLine"), source.indexOf("function QrReceiptDivider"));

test("QR cooking progress uses a shared five-column grid and merges the side completion area", () => {
  assert.match(progressComponent, /gridTemplateColumns: "17fr 17fr 17fr 29fr 20fr"/);
  assert.match(progressComponent, /kdsKind === "POT"/);
  assert.match(progressComponent, /label: "주방완료"/);
  assert.match(progressComponent, /label: "찌개끓이기"/);
  assert.match(progressComponent, /label: "조리완료", span: 3/);
  assert.match(progressComponent, /span === 3 \? "col-span-3"/);
  assert.match(source, /<QrCookingProgressLine kdsKind=\{item\.kdsKind\} progress=\{progress\} \/>/);
});

test("QR boiling progress appears inline without a remaining-time row", () => {
  assert.match(progressComponent, /`찌개끓이기 \$\{progress\.timerElapsedSegments \* 10\}%`/);
  assert.match(progressComponent, /\{isBoil && current \? currentLabel : label\}/);
  assert.doesNotMatch(progressComponent, /remainingSeconds|남은 시간/);
});
