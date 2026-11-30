import assert from "node:assert/strict";
import test from "node:test";
import { sortGridRows } from "./admin-grid-sort.ts";

test("daily sales report sorts ISO dates newest first across month and year boundaries", () => {
  const rows = [
    { date: "2026-11-13" },
    { date: "2025-12-31" },
    { date: "2026-11-30" },
    { date: "2026-01-01" },
  ];

  assert.deepEqual(
    sortGridRows(rows, { key: "date", direction: "desc" }, { date: "date" }, (row) => row.date),
    [rows[2], rows[0], rows[3], rows[1]],
  );
});
