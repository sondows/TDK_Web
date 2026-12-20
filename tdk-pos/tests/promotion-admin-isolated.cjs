/* eslint-disable @typescript-eslint/no-require-imports -- isolated TEST runner */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");
const dotenv = require("dotenv");

const root = process.cwd();
const env = dotenv.config({ path: path.join(root, ".env.local"), quiet: true }).parsed;
assert.equal(env?.DB_NAME, "TDK_POS_TEST");

async function run() {
  const backups = path.join(root, ".codex-backups");
  const isolated = path.resolve(backups, process.argv[2] ?? "");
  assert.equal(path.dirname(isolated), backups);
  assert.match(path.basename(isolated), /^promotion-layout-test-[A-Za-z0-9]+$/);
  assert.equal(fs.lstatSync(isolated).isSymbolicLink(), false);
  assert.equal(fs.realpathSync(path.join(isolated, "node_modules")), fs.realpathSync(path.join(root, "node_modules")));
  for (const file of ["src/app/admin/menus/promotions/PromotionsClient.tsx", "src/app/admin/menus/promotions/PromotionNameFields.tsx", "src/app/admin/menus/promotions/promotions.module.css", "src/app/api/admin/promotions/preview/route.ts", "src/app/api/qr/promotion-preview/route.ts", "src/app/api/qr/table-orders/route.ts", "src/lib/promotion-engine.ts", "src/lib/promotion-admin.ts", "src/lib/qr-promotion-names.ts"]) {
    assert.ok(fs.readFileSync(path.join(root, file)).equals(fs.readFileSync(path.join(isolated, file))), `Stale isolated source: ${file}`);
  }
  const base = "http://localhost:3018";
  const testEnv = { ...process.env, ...env, DB_NAME: "TDK_POS_TEST", NODE_ENV: "development", PORT: "3018", TDK_APP_BIND_HOST: "127.0.0.1", TDK_PROMOTION_TEST_BASE_URL: base };
  const server = spawn(process.execPath, ["server.cjs"], { cwd: isolated, env: testEnv, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  let exited = false, listening = false;
  const diagnostics = [];
  const collect = data => {
    for (const line of String(data).split(/\r?\n/)) {
      if (line.includes("TDK app listening on 127.0.0.1:3018")) listening = true;
      if (/Module not found|Cannot find module|Failed to proxy|socket hang up|Can't resolve/.test(line)) diagnostics.push(line.slice(0, 300));
    }
  };
  server.stdout.on("data", collect);
  server.stderr.on("data", collect);
  server.on("exit", () => { exited = true; });
  try {
    let ready = false;
    for (let i = 0; i < 120; i++) {
      if (exited) throw new Error("Isolated TEST server exited");
      if (listening) {
        try {
          const response = await fetch(`${base}/api/db-test`, { signal: AbortSignal.timeout(3000) });
          if ((await response.json()).result?.[0]?.database_name === "TDK_POS_TEST") { ready = true; break; }
        } catch { /* Wait for our isolated server. */ }
      }
      await sleep(500);
    }
    assert.ok(ready, "Isolated TEST server did not become ready");
    console.log("Isolated server ready with TDK_POS_TEST");
    if (!process.argv.includes("--full-orders-only") && !process.argv.includes("--names-only")) {
      const test = spawn(process.execPath, ["tests/promotion-admin-http.integration.mjs", "--api-only", ...(process.argv.includes("--browser") ? ["--browser"] : [])], {
        cwd: root, env: testEnv, windowsHide: true, stdio: "inherit",
      });
      const code = await new Promise((done, reject) => { test.once("exit", done); test.once("error", reject); });
      if (code !== 0) throw new Error(`Promotion TEST exited ${code}: ${diagnostics.slice(-5).join(" | ")}`);
    }
    if (process.argv.includes("--orders") || process.argv.includes("--full-orders-only") || process.argv.includes("--names-only")) {
      const orders = spawn(process.execPath, ["tests/promotion-orders.integration.mjs", ...(process.argv.includes("--names-only") ? ["--promotion-names-only"] : process.argv.includes("--orders") ? ["--pos-preview-only"] : [])], { cwd: root, env: testEnv, windowsHide: true, stdio: "inherit" });
      const result = await new Promise((done, reject) => { orders.once("exit", done); orders.once("error", reject); });
      assert.equal(result, 0, "Existing order promotion regression");
    }
  } finally {
    if (!exited) server.kill();
    console.log(`Verification checkpoint: ${path.relative(root, isolated)}`);
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
