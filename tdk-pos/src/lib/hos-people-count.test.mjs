import test from "node:test";
import assert from "node:assert/strict";
import { formatHosPeopleCount, resolveHosPeopleCount } from "./hos-people-count.ts";

test("formats adult and child counts without zero entries", () => {
  assert.equal(formatHosPeopleCount({ personCount: 2, babyCount: 0 }), "성인2");
  assert.equal(formatHosPeopleCount({ personCount: 2, babyCount: 1 }), "성인2.아동1");
  assert.equal(formatHosPeopleCount({ personCount: 0, babyCount: 2 }), "아동2");
  assert.equal(formatHosPeopleCount({ personCount: 4, babyCount: 2 }), "성인4.아동2");
});

test("hides zero or unentered HOS people counts without converting null to zero", () => {
  assert.equal(formatHosPeopleCount({ personCount: 0, babyCount: 0 }), null);
  assert.equal(formatHosPeopleCount({ personCount: null, babyCount: null }), null);
  assert.equal(formatHosPeopleCount({ personCount: null, babyCount: 2 }), "아동2");
  assert.equal(formatHosPeopleCount(null), null);
});

test("stored nonzero POS people counts take precedence over stew-order defaults", () => {
  assert.deepEqual(resolveHosPeopleCount({ personCount: 2, babyCount: 1, stewOrderCount: 4 }), { personCount: 2, babyCount: 1 });
});

test("unset 0/0 counts use the existing kimchi-stew order default", () => {
  assert.deepEqual(resolveHosPeopleCount({ personCount: 0, babyCount: 0, stewOrderCount: 3 }), { personCount: 3, babyCount: 0 });
});

test("a just-saved explicit zero count remains visible for the current session", () => {
  assert.deepEqual(resolveHosPeopleCount({ personCount: 0, babyCount: 0, stewOrderCount: 3, savedOverride: { personCount: 0, babyCount: 0 } }), { personCount: 0, babyCount: 0 });
});

test("stale local counts do not override newer POS values", () => {
  assert.deepEqual(resolveHosPeopleCount({ personCount: 4, babyCount: 1, stewOrderCount: 3, savedOverride: { personCount: 2, babyCount: 0 } }), { personCount: 4, babyCount: 1 });
});
