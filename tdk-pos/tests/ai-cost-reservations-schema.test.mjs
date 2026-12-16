import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
test("migration targets are explicit and do not activate or populate budgets", () => {
  const testSql = readFileSync(new URL("../db-migrations/20261214_ai_cost_reservations_TEST.sql", import.meta.url), "utf8");
  const prod = readFileSync(new URL("../db-migrations/20261214_ai_cost_reservations_PRODUCTION.sql", import.meta.url), "utf8");
  assert.match(testSql, /^USE `TDK_POS_TEST`;/);
  assert.equal(testSql.replace("USE `TDK_POS_TEST`;", "USE `TDK_POS`;"), prod);
  assert.equal((testSql.match(/CREATE TABLE/g) ?? []).length, 2);
  assert.doesNotMatch(testSql, /(?:^|;)\s*(?:DROP|TRUNCATE|INSERT|UPDATE|DELETE)\b/im);
  assert.match(testSql, /FOREIGN KEY \(`model_id`,`price_version`\)/);
});
