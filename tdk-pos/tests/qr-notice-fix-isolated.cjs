/* eslint-disable @typescript-eslint/no-require-imports -- isolated TEST runner */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const dotenv = require("dotenv");

const root = process.cwd();
const env = dotenv.config({ path: path.join(root, ".env.local"), quiet: true }).parsed;
assert.equal(env?.DB_NAME, "TDK_POS_TEST");
const run = async () => {
  const backups = path.resolve(root, ".codex-backups");
  const dir = path.resolve(backups, process.argv[2] ?? "");
  assert.equal(path.dirname(dir), backups);
  assert.match(path.basename(dir), /^qr-notice-fix-test-[A-Za-z0-9]+$/);
  assert.equal(fs.lstatSync(dir).isSymbolicLink(), false);
  assert.equal(fs.realpathSync(path.join(dir, "node_modules")), fs.realpathSync(path.join(root, "node_modules")));
  for (const file of ["src/app/admin/qr/title/QrContentAreaManager.tsx", "src/app/admin/qr/title/QrTitleSettingsPage.tsx",
    "src/app/api/admin/qr-content/route.ts", "src/app/api/admin/qr-content/[itemId]/route.ts", "src/lib/qr-content.ts", "src/lib/qr-content-errors.ts", "src/db/schema.ts",
    "src/app/qrorder/QrHomeContent.tsx", "src/app/qrorder/QrOrderHistory.tsx", "src/app/webtoon/WebtoonReader.tsx", "src/lib/qr-copy.ts"]) {
    assert.ok(fs.readFileSync(path.join(root, file)).equals(fs.readFileSync(path.join(dir, file))), `Stale isolated copy: ${file}`);
  }
  const isolatedEnv = { ...process.env, ...env, DB_NAME: "TDK_POS_TEST", NODE_ENV: "development", PORT: "3017",
    TDK_APP_BIND_HOST: "127.0.0.1", QR_NOTICE_IMAGE_STORAGE_PATH: path.join(dir, "notice-images") };
  const server = spawn(process.execPath, ["server.cjs"], { cwd: dir, env: isolatedEnv, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  let serverExited = false, ownServerListening = false;
  const diagnostics = [];
  const recordDiagnostics = data => {
    for (const line of String(data).split(/\r?\n/)) if (/Module not found|Cannot find module|Module parse|Can't resolve|ENOENT/.test(line)) diagnostics.push(line.slice(0, 300));
  };
  server.stdout.on("data", data => { if (String(data).includes("TDK app listening on 127.0.0.1:3017")) ownServerListening = true; });
  server.stdout.on("data", recordDiagnostics); server.stderr.on("data", recordDiagnostics);
  server.on("exit", () => { serverExited = true; });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 120; attempt++) {
      if (serverExited) throw new Error("Isolated server exited; port or startup unavailable");
      try {
        if (!ownServerListening) throw new Error("Waiting for our server");
        const response = await fetch("http://127.0.0.1:3017/api/db-test", { signal: AbortSignal.timeout(3000) });
        const result = await response.json();
        if (result.result?.[0]?.database_name === "TDK_POS_TEST") { ready = true; break; }
      } catch { /* Wait for isolated startup. */ }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    if (!ready) throw new Error("Isolated TEST server did not become ready");
    console.log("Isolated server ready with TDK_POS_TEST");
    const test = spawn(process.execPath, ["tests/qr-notice-final2-http.integration.mjs", "--isolated", ...process.argv.slice(3).filter(arg => ["--browser", "--visibility-browser", "--visibility-api", "--history-accordion-browser"].includes(arg))],
      { cwd: root, env: { ...process.env, ...env }, windowsHide: true, stdio: "inherit" });
    const exitCode = await new Promise((resolve, reject) => { test.on("error", reject); test.on("exit", resolve); });
    if (exitCode !== 0) throw new Error(`TEST integration exited ${exitCode}: ${diagnostics.slice(-5).join(" | ")}`);
  } finally {
    if (!serverExited) server.kill();
  }
};
run().catch(error => { console.error(error.message); process.exitCode = 1; });
