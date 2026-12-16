import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { assertTestConnection, assertUnchanged, assertWriteReady } from "../scripts/ai-2a-db-race-guard.mjs";

test("database guard requires both configured and actual TEST database", () => {
  assert.doesNotThrow(() => assertTestConnection("TDK_POS_TEST", "TDK_POS_TEST"));
  for (const pair of [["TDK_POS", "TDK_POS_TEST"], ["TDK_POS_TEST", "TDK_POS"], ["TDK_POS_TEST", null]]) {
    assert.throws(() => assertTestConnection(...pair));
  }
});

test("snapshot comparison detects external values and revision changes", () => {
  const before = [{ key: "example", value: "old", revision: 1 }];
  assert.doesNotThrow(() => assertUnchanged(before, structuredClone(before)));
  assert.throws(() => assertUnchanged(before, [{ key: "example", value: "new", revision: 1 }]));
  assert.throws(() => assertUnchanged(before, [{ key: "example", value: "old", revision: 2 }]));
});

test("writes stay blocked when any safety or recovery prerequisite is missing", () => {
  const ready = { transportBlocked: true, runtimeDisabled: true, snapshotsAvailable: true, recoveryVerified: true };
  for (const key of Object.keys(ready)) assert.throws(() => assertWriteReady({ ...ready, [key]: false }));
});

test("incomplete execution exits before attempting a database connection", () => {
  const result = spawnSync(process.execPath, ["scripts/ai-2a-db-race-preflight.mjs", "--run"], {
    encoding: "utf8", env: { ...process.env, DB_NAME: "TDK_POS", DB_HOST: "invalid.example" },
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /SKIPPED/);
  assert.doesNotMatch(result.stderr, /ECONN|ENOTFOUND|ETIMEDOUT/);
});
