import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { qrOrderSummaryPeopleLabel } from "./qr-order-summary-panel-model.ts";

const source = readFileSync(new URL("../app/qrorder/QrOrderHistory.tsx", import.meta.url), "utf8");

test("summary panel uses registered visitor counts and omits zero counts", () => {
  assert.match(source, /qrOrderSummaryPeopleLabel\(payload\?\.confirmedPeople \?\? null\)/);
  assert.equal(qrOrderSummaryPeopleLabel({ adult: 2, child: 2 }), "(성인2, 아동2)");
  assert.equal(qrOrderSummaryPeopleLabel({ adult: 2, child: 0 }), "(성인2)");
  assert.equal(qrOrderSummaryPeopleLabel({ adult: 4, child: 0 }), "(성인4)");
  assert.equal(qrOrderSummaryPeopleLabel({ adult: 0, child: 2 }), "(아동2)");
  assert.equal(qrOrderSummaryPeopleLabel({ adult: 0, child: 0 }), "");
  assert.equal(qrOrderSummaryPeopleLabel(null), "인원 확인 불가");
});
