import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { sql } from "drizzle-orm";
import ts from "typescript";
import * as schema from "../src/db/schema.ts";
import * as model from "../src/lib/kds-model.ts";

assert.equal(process.env.DB_NAME, "TDK_POS_TEST", "Run with the TDK_POS_TEST environment");
const { db, pool } = await import("../src/db/index.ts");
const nativeRequire = createRequire(import.meta.url);
const modules = {
  "server-only": {},
  "@/db/schema": schema,
  "@/lib/kds-model": model,
  "@/lib/kds-completion-countdown-setting": { getKdsCompletionCountdownSeconds: async () => 3 },
};

function load(relativePath) {
  const source = readFileSync(new URL(relativePath, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const loadedModule = { exports: {} };
  runInNewContext(compiled, { Response, performance, console, module: loadedModule, exports: loadedModule.exports,
    require: name => name in modules ? modules[name] : nativeRequire(name) });
  return loadedModule.exports;
}

const snapshotSql = sql`SELECT setting_key AS settingKey, setting_value AS settingValue, updated_by_staff_id AS staffId,
    DATE_FORMAT(updated_at,'%Y-%m-%d %H:%i:%s') AS updatedAt
  FROM system_settings WHERE setting_key IN ('kds_boil_time_1','kds_boil_time_2','kds_boil_time_3','kds_boil_time_default')
  ORDER BY setting_key`;
const snapshot = async (connection, lock = false) => {
  const [rows] = await connection.execute(lock ? sql`${snapshotSql} FOR UPDATE` : snapshotSql);
  return rows;
};
const request = (method, body) => new Request("http://localhost", {
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const success = async response => {
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body;
};

const rollback = new Error("Roll back isolated KDS settings verification");
let before;
try {
  try {
    await db.transaction(async tx => {
      const [[database]] = await tx.execute(sql`SELECT DATABASE() AS name`);
      assert.equal(database.name, "TDK_POS_TEST");
      before = await snapshot(tx, true);
      const [[worker]] = await tx.execute(sql`SELECT staff_id AS staffId FROM staff
        WHERE is_active=1 AND kds_enabled=1 AND staff_code<>'000' AND employee_pin_hash IS NOT NULL AND staff_id<>544
        ORDER BY staff_id LIMIT 1`);
      const [[owner]] = await tx.execute(sql`SELECT staff_id AS staffId FROM staff
        WHERE is_active=1 AND role='OWNER' AND staff_id<>544 ORDER BY staff_id LIMIT 1`);
      assert.ok(worker && owner, "The TEST DB must have a KDS-enabled worker and an owner");
      // Keep both production writers inside the same outer transaction. This test
      // supplies session identities and never opens a device session or writes an order.
      modules["@/db"] = { db: { select: tx.select.bind(tx), transaction: async callback => callback(tx) } };
      modules["@/lib/kds-auth"] = { getCurrentKdsStaff: async () => worker };
      modules["@/lib/admin-auth"] = { requireAdminAccess: async () => null, getCurrentAdminStaff: async () => ({ ...owner, role: "OWNER" }) };
      modules["@/lib/permissions"] = { canManageSettings: role => role === "OWNER" };
      const store = load("../src/lib/kds-cooking-settings.ts");
      modules["@/lib/kds-cooking-settings"] = store;
      const adm = load("../src/app/api/admin/kds-cooking/route.ts");
      const kds = load("../src/app/api/kitchen/cooking-settings/route.ts");

      const original = await store.getKdsCookingSettings();
      const next = original.boilTimeOptions.find(minutes => minutes !== original.defaultBoilTimeMinutes);
      assert.equal((await success(await kds.PATCH(request("PATCH", { defaultBoilTimeMinutes: next })))).cookingSettings.defaultBoilTimeMinutes, next);
      const afterKds = await snapshot(tx);
      assert.deepEqual(afterKds.filter(row => row.settingKey !== store.KDS_COOKING_SETTING_KEYS.default),
        before.filter(row => row.settingKey !== store.KDS_COOKING_SETTING_KEYS.default));
      const defaultRow = afterKds.find(row => row.settingKey === store.KDS_COOKING_SETTING_KEYS.default);
      assert.equal(defaultRow.settingValue, String(next));
      assert.equal(Number(defaultRow.staffId), Number(worker.staffId));
      assert.deepEqual((await success(await adm.GET())).settings, { boilTimeOptions: Array.from(original.boilTimeOptions), defaultBoilTimeMinutes: next });
      await success(await kds.PATCH(request("PATCH", { defaultBoilTimeMinutes: next })));
      assert.deepEqual(await snapshot(tx), afterKds);

      const completionMinutes = [];
      modules["@/lib/kds-server"] = {
        requestKdsTaskCompletion: async (...args) => { completionMinutes.push(args[5]); return {}; },
        requestKdsTableCompletion: async (...args) => { completionMinutes.push(args[2]); return {}; },
      };
      const itemRoute = load("../src/app/api/kitchen/tasks/[taskId]/route.ts");
      const tableRoute = load("../src/app/api/kitchen/tables/[sessionId]/complete/route.ts");
      await success(await itemRoute.POST(request("POST", { action: "REQUEST_COMPLETION", expectedStatus: "COOKING",
        expectedChangedAtMs: 100, completionInputButton: "STATUS", potStatusCompletion: true }), { params: Promise.resolve({ taskId: "1" }) }));
      const tableRequest = { action: "REQUEST", selectedPotTasks: true, potStatusCompletion: true,
        tasks: [{ taskId: 1, status: "COOKING", changedAtMs: 100 }] };
      const tableContext = { params: Promise.resolve({ sessionId: "1" }) };
      await success(await tableRoute.POST(request("POST", tableRequest), tableContext));
      const explicit = original.defaultBoilTimeMinutes;
      await success(await tableRoute.POST(request("POST", { ...tableRequest, postCookTimerMinutes: explicit }), tableContext));
      assert.deepEqual(completionMinutes, [next, next, explicit]);

      const options = Array.from({ length: 60 }, (_, index) => index + 1)
        .filter(minutes => !original.boilTimeOptions.includes(minutes)).slice(0, 3).reverse();
      const admChange = { boilTimeOptions: options, defaultBoilTimeMinutes: options[1] };
      await success(await adm.PUT(request("PUT", admChange)));
      assert.deepEqual(JSON.parse(JSON.stringify(await store.getKdsCookingSettings())), admChange);
      const afterAdm = await snapshot(tx);
      assert.equal((await kds.PATCH(request("PATCH", { defaultBoilTimeMinutes: next }))).status, 409);
      assert.deepEqual(await snapshot(tx), afterAdm);
      await success(await kds.PATCH(request("PATCH", { defaultBoilTimeMinutes: options[0] })));
      assert.deepEqual((await success(await adm.GET())).settings, { ...admChange, defaultBoilTimeMinutes: options[0] });
      throw rollback;
    }, { isolationLevel: "repeatable read" });
    assert.fail("The isolated TEST transaction must roll back");
  } catch (error) {
    if (error !== rollback) throw error;
  } finally {
    if (before) {
      assert.deepEqual(await snapshot(db), before);
      console.log("TDK_POS_TEST: four setting rows match the original values and write metadata after rollback");
    }
  }
  console.log("TDK_POS_TEST: KDS default-only write, ADM read/write, latest-option validation and completion defaults passed");
} finally {
  await pool.end();
}
