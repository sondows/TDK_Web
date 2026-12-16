import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("TEST and PRODUCTION migrations differ only by explicit database target", () => {
  const testSql = readFileSync(new URL("../db-migrations/20261213_ai_knowledge_localization_TEST.sql", import.meta.url), "utf8");
  const productionSql = readFileSync(new URL("../db-migrations/20261213_ai_knowledge_localization_PRODUCTION.sql", import.meta.url), "utf8");
  assert.match(testSql, /^USE `TDK_POS_TEST`;/);
  assert.equal(testSql.replace("USE `TDK_POS_TEST`;", "USE `TDK_POS`;"), productionSql);
  assert.equal((testSql.match(/CREATE TABLE/g) ?? []).length, 2);
  assert.doesNotMatch(testSql, /DROP\s+TABLE|ALTER\s+TABLE|TRUNCATE|DELETE\s+FROM/i);
  assert.match(testSql, /ON DELETE CASCADE/);
  assert.match(testSql, /'zh-CN', 'zh-TW'/);
});
