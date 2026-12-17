import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../app/qrorder/QrOrderHistory.tsx", import.meta.url), "utf8");

test("QR order history omits options in pending and accepted order rows", () => {
  const pendingStart = source.indexOf("requestItems.map((item, index) =>");
  const pendingEnd = source.indexOf("</ul>", pendingStart);
  const acceptedStart = source.indexOf("const renderPosItem");
  const acceptedEnd = source.indexOf("return <div key={`${round.source}", acceptedStart);

  assert.notEqual(pendingStart, -1);
  assert.notEqual(acceptedStart, -1);
  assert.doesNotMatch(source.slice(pendingStart, pendingEnd), /item\.options/);
  assert.doesNotMatch(source.slice(acceptedStart, acceptedEnd), /item\.options/);
  assert.match(source.slice(pendingStart, pendingEnd), /grid-cols-\[minmax\(0,1fr\)_3rem_5\.5rem\] items-center/);
  assert.match(source.slice(acceptedStart, acceptedEnd), /grid-cols-\[minmax\(0,1fr\)_3rem_5\.5rem\] items-center/);
});

test("the bottom order summary retains option labels", () => {
  const summaryStart = source.indexOf("{visibleAggregateItems.map");
  const summaryEnd = source.indexOf("</QrOrderSummaryPanel>", summaryStart);
  assert.notEqual(summaryStart, -1);
  assert.match(source.slice(summaryStart, summaryEnd), /item\.optionLabel/);
});
