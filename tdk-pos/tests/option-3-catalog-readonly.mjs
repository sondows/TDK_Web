import assert from "node:assert/strict";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local", quiet: true });
assert.equal(process.env.DB_NAME, "TDK_POS_TEST");
const { pool } = await import("../src/db/index.ts");
try {
  const [[identity]] = await pool.query("SELECT DATABASE() AS name");
  assert.equal(identity.name, "TDK_POS_TEST");
  const { loadQrMenuCatalog } = await import("../src/lib/qr-menu-catalog.ts");
  const result = await loadQrMenuCatalog();
  assert.ok(result.menus.length);
  assert.ok(result.menus.every(menu => /^[a-f0-9]{64}$/.test(menu.optionRevision ?? "")));
  assert.doesNotMatch(JSON.stringify(result), /kitchenDescription|kitchen_description/);
  console.log(JSON.stringify({ database: identity.name, mode: "READ_ONLY", menus: result.menus.length, revisions: "PASS", kitchenExposure: "NONE" }));
} finally { await pool.end(); }
