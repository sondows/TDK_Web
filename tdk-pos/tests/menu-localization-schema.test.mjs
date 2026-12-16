import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("TEST and production SQL use separate explicit targets and the same non-destructive DDL", () => {
  const testSql = readFileSync("db-migrations/20261213_menu_localization_TEST.sql", "utf8");
  const productionSql = readFileSync("db-migrations/20261213_menu_localization_PRODUCTION.sql", "utf8");
  assert.match(testSql, /USE `TDK_POS_TEST`;/);
  assert.match(productionSql, /USE `TDK_POS`;/);
  for (const content of [testSql, productionSql]) {
    assert.doesNotMatch(content, /\b(?:DROP|TRUNCATE|DELETE|ALTER)\s+(?:TABLE|FROM)\b/i);
    assert.equal((content.match(/CREATE TABLE /g) ?? []).length, 2);
    assert.match(content, /CHECK \(`locale_code` IN \('en', 'ja', 'zh-CN', 'zh-TW'\)\)/);
    assert.match(content, /CONSTRAINT `ck_mle_owner`/);
  }
  assert.equal(testSql.slice(testSql.indexOf("CREATE TABLE")), productionSql.slice(productionSql.indexOf("CREATE TABLE")));
});
