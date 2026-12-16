import assert from "node:assert/strict";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const { db, pool } = await import("../src/db/index.ts");
try {
  const [rows] = await pool.query("SELECT DATABASE() name"); assert.equal(rows[0].name, "TDK_POS_TEST");
  const { getAiCostDashboard } = await import("../src/lib/ai-cost-dashboard.ts");
  const result = await getAiCostDashboard();
  assert.match(result.period, /^\d{4}-\d{2}$/); assert.deepEqual(result.areas.map(x => x.area), ["GLOBAL", "ADMIN", "CUSTOMER"]);
  assert.equal(result.openAi.status, "NOT_QUERIED"); assert.equal(result.openAi.amount, null); assert.equal(result.exchangeRate, null);
  assert.ok(db); console.log(JSON.stringify({ database: "TDK_POS_TEST", readOnly: true, dashboard: "PASS", openAiRequests: 0 }));
} finally { await pool.end(); }
