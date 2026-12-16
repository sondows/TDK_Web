/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { MySqlDialect, int, mysqlTable } = require("drizzle-orm/mysql-core");
const ts = require("typescript");

const schema = {
  diningTables: mysqlTable("dining_tables", { tableId: int("table_id") }),
  tableSessions: mysqlTable("table_sessions", {
    sessionId: int("session_id"), tableId: int("table_id"), status: int("status"), groupId: int("group_id"),
  }),
  tableSessionMerges: mysqlTable("table_session_merges", {
    mergeId: int("merge_id"), sourceSessionId: int("source_session_id"),
    destinationSessionId: int("destination_session_id"), status: int("status"),
  }),
};
const code = ts.transpileModule(readFileSync(require.resolve("./order-visit-lock.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const loaded = {};
new Function("exports", "require", code)(loaded, name => {
  if (name === "server-only") return {};
  if (name === "@/db/schema") return schema;
  return require(name);
});
const { lockOrderVisits, OrderVisitScopeChanged } = loaded;

function fakeTransaction(reads) {
  const locks = [];
  const dialect = new MySqlDialect();
  return {
    locks,
    tx: {
      select: () => ({ from: table => ({ where: condition => ({
        orderBy: () => {
          assert.equal(table, reads[0]?.table);
          return Promise.resolve(reads.shift().rows);
        },
        for: mode => {
          assert.equal(mode, "update");
          locks.push([table, ...dialect.sqlToQuery(condition).params]);
          return Promise.resolve([]);
        },
      }) }) }),
    },
  };
}

const visit = (id, tableId, groupId = null) => ({ id, tableId, groupId, status: "OPEN" });
const sessions = rows => ({ table: schema.tableSessions, rows });
const merges = rows => ({ table: schema.tableSessionMerges, rows });

test("locks deduplicated party tables and merged source before any session", async () => {
  const base = visit(40, 20, 17);
  const peer = visit(10, 50, 17);
  const source = visit(30, 5);
  const merge = { id: 12, source: 30, destination: 10 };
  const scope = [sessions([base]), merges([]),
    sessions([peer, base]), merges([merge]), sessions([peer, source, base]), merges([merge])];
  const { tx, locks } = fakeTransaction([...scope, ...scope]);
  await lockOrderVisits(tx, { tableIds: [20, 20], sessionIds: [40, 40] });
  assert.deepEqual(locks, [
    [schema.diningTables, 5], [schema.diningTables, 20], [schema.diningTables, 50],
    [schema.tableSessions, 10], [schema.tableSessions, 30], [schema.tableSessions, 40],
  ]);
});

test("rejects a moved session without taking additional locks", async () => {
  const { tx, locks } = fakeTransaction([
    sessions([visit(7, 18)]), merges([]), sessions([visit(7, 2)]), merges([]),
  ]);
  await assert.rejects(lockOrderVisits(tx, { sessionIds: [7] }), OrderVisitScopeChanged);
  assert.deepEqual(locks, [[schema.diningTables, 18], [schema.tableSessions, 7]]);
});
