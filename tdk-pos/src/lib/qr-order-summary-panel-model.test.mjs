import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { qrOrderSummaryPanelIsOpen, qrOrderSummaryPanelTranslate, qrOrderSummaryPeopleLabel } from "./qr-order-summary-panel-model.ts";

const historySource = readFileSync(new URL("../app/qrorder/QrOrderHistory.tsx", import.meta.url), "utf8");

test("summary header formats registered visitor counts without zero entries", () => {
  assert.equal(qrOrderSummaryPeopleLabel({ adult: 2, child: 2 }), "(성인2, 아동2)");
  assert.equal(qrOrderSummaryPeopleLabel({ adult: 2, child: 0 }), "(성인2)");
  assert.equal(qrOrderSummaryPeopleLabel({ adult: 0, child: 2 }), "(아동2)");
  assert.equal(qrOrderSummaryPeopleLabel({ adult: 0, child: 0 }), "");
  assert.equal(qrOrderSummaryPeopleLabel(null), "인원 확인 불가");
});

test("summary panel drag is clamped and settles at open or collapsed snap points", () => {
  const height = 500;
  const peek = 40;
  assert.equal(qrOrderSummaryPanelTranslate(false, height, peek), 460);
  assert.equal(qrOrderSummaryPanelTranslate(false, height, peek, -500), 0);
  assert.equal(qrOrderSummaryPanelTranslate(true, height, peek, 500), 460);
  assert.equal(qrOrderSummaryPanelTranslate(true, height, peek, -20), 0);
  assert.equal(qrOrderSummaryPanelIsOpen(100, height, peek), true);
  assert.equal(qrOrderSummaryPanelIsOpen(300, height, peek), false);
});

test("order history wires a collapsed, tappable and draggable bottom summary panel", () => {
  assert.match(historySource, /function QrOrderSummaryPanel/);
  assert.match(historySource, /const \[open, setOpen\] = useState\(false\)/);
  assert.match(historySource, /aria-expanded=\{open\}/);
  assert.match(historySource, /const peekHeight = 40/);
  assert.match(historySource, /h-\[40px\] rounded-t-\[12px\]/);
  assert.match(historySource, /top-\[5px\] h-\[3px\] w-9/);
  assert.match(historySource, /h-1 w-10/);
  assert.match(historySource, /h-\[68px\]/);
  assert.match(historySource, /onClick=\{event =>/);
  assert.match(historySource, /onPointerDown=\{startDrag\}/);
  assert.match(historySource, /onPointerMove=\{moveDrag\}/);
  assert.match(historySource, /onPointerUp=\{event => finishDrag\(event\)\}/);
  assert.match(historySource, /onPointerCancel=\{event => finishDrag\(event, true\)\}/);
  assert.match(historySource, /onPointerDown=\{startBodyDrag\}/);
  assert.match(historySource, /panelBody\.addEventListener\("touchmove", onTouchMove, \{ passive: false \}\)/);
  assert.match(historySource, /if \(event\.cancelable\) event\.preventDefault\(\)/);
  assert.match(historySource, /scrollBody\.scrollTop = Math\.max\(0, drag\.startScrollTop - delta\)/);
  assert.match(historySource, /body\.style\.position = "fixed"/);
  assert.match(historySource, /root\.style\.overscrollBehavior = "none"/);
  assert.match(historySource, /overflow-y-auto overscroll-contain/);
  assert.match(historySource, /id="qr-order-summary-body" inert=\{!open\}/);
  assert.match(historySource, /\{showSummaryPanel && <QrOrderSummaryPanel/);
  assert.match(historySource, /unifiedRounds\.map\(round/);
  assert.match(historySource, /bottom: QR_BOTTOM_NAV_HEIGHT/);
});
